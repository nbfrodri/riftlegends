import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
	CareerBackup,
	CareerCopyStatus,
	SaveFailure,
} from "@rift-legends/contracts";
import { claimTemporary, finish, writeAtomic } from "./atomic";
import { saveFailure } from "./failure";
import { JOURNALS, parkSafety, removeFiles } from "./leftovers";
import { metaOf, readCareer, readMeta } from "./meta";
import { bytesSource, isPacked, pack, readLabel } from "./packed";
import type { CareerSnapshot, pinCopy } from "./snapshot";

// The copies of a career (plan 28, #808), in `backups/<id>/`: one when the
// game reaches a new month, the last 3 kept, and a safety copy before a build
// replaces the career's file. A copy is written atomically (#973), so a
// failed copy never takes a copy's name, and compressed (#1452). A copy can
// take the career's place again (#809).

/** Monthly copies kept: the next one deletes the oldest (P1). */
const MONTHS_KEPT = 3;
const MONTHLY = /^month-\d{4}-(0[1-9]|1[0-2])\.sqlite$/;
type Pinned = ReturnType<typeof pinCopy>;

/** A month whose copy waits for its turn on the disk. */
interface Waiting {
	readonly reached: string;
	readonly pinned: Pinned;
	readonly result: Pinned["result"];
}

/** The month of a game date (`2026-02-01` is `2026-02`), if it is one. */
const monthOf = (gameDate: string) =>
	/^(\d{4}-\d{2})-\d{2}$/.exec(gameDate)?.[1];

/**
 * The monthly copies of an open career whose file is at the game date
 * `gameDate`. After each save, a save that reaches another month starts a
 * copy, named by that month: one command that crosses two months makes one
 * copy. It holds that save, or a later one of its month if its reader starts
 * late (#2199). Besides the copy being written, one month waits in memory at
 * most: on a disk that has not caught up, a new month takes the place of the
 * one that waits, which gets no copy (#1837). A copy that fails goes to
 * `onError`; if the disk is to blame, `status` says why until a later one is
 * written. The saved command stays. Closing drops queued writes and their
 * bytes. A write already running can finish, and the next session's copies
 * wait for it.
 */
export function monthlyCopies(
	dir: string,
	pin: () => Pinned,
	gameDate: string,
	onError: (error: unknown) => void,
	previous?: Promise<void>,
) {
	let month = monthOf(gameDate);
	let copying = previous ?? Promise.resolve();
	/** Whether the copies of the session before this one are still going. */
	let blocked = previous !== undefined;
	previous?.then(() => {
		blocked = false;
	});
	let beforeSave: Pinned["beforeSave"] | undefined;
	const readers = new Set<Pinned>();
	let publishing: Pinned | undefined;
	let waiting: Waiting | undefined;
	let pending = 0;
	let failed: SaveFailure | null = null;
	let closed = false;

	const copy = async (to: string, { bytes, meta = {} }: CareerSnapshot) => {
		mkdirSync(dir, { recursive: true });
		const current = `month-${to}.sqlite`;
		await writeAtomic(join(dir, current), (path) =>
			pack(path, bytesSource(bytes), meta),
		);
		// A restore can rewind the calendar. Keep this write even on a clock
		// tie, and the most recently written of the other months (#1829).
		const previous = readdirSync(dir, { withFileTypes: true })
			.filter(
				(entry) =>
					entry.isFile() && entry.name !== current && MONTHLY.test(entry.name),
			)
			.map(({ name }) => join(dir, name))
			.map((path) => ({ path, time: statSync(path).mtimeMs }))
			.sort((a, b) => b.time - a.time || b.path.localeCompare(a.path));
		for (const { path } of previous.slice(MONTHS_KEPT - 1))
			rmSync(path, { force: true });
	};

	/** The month that waits, whose turn it is: no other takes its place now. */
	const takeWaiting = () => {
		const next = waiting;
		waiting = undefined;
		return next;
	};

	/** `settled` waits for the reader of a month with no copy, not its bytes. */
	const drop = ({ result }: Waiting) => {
		const done = result.then(() => {});
		copying = copying.then(() => done);
	};

	const publish = async ({ reached, pinned, result }: Waiting) => {
		const open = !closed;
		if (open) publishing = pinned;
		const snapshot = await result;
		publishing = undefined;
		if (!snapshot) return;
		if ("error" in snapshot) throw snapshot.error;
		if (!open) return;
		await copy(reached, snapshot);
		if (!closed) failed = null;
	};

	/** Reads the career as it is now, for the copy of the month `reached`. */
	const read = (reached: string): Waiting => {
		const pinned = pin();
		readers.add(pinned);
		beforeSave = pinned.beforeSave;
		const result = pinned.result.then((snapshot) => {
			readers.delete(pinned);
			if (beforeSave === pinned.beforeSave) beforeSave = undefined;
			return snapshot;
		});
		return { reached, pinned, result };
	};

	/** The month a save at `gameDate` reaches, if it is another one. */
	const crossed = (gameDate: string) => {
		const reached = monthOf(gameDate);
		return reached === month ? undefined : reached;
	};

	return {
		/** Call before a save writes, with the game date it saves. */
		beforeSave: (gameDate: string) =>
			beforeSave?.(crossed(gameDate) !== undefined),
		/** Call after a save is on disk, with the game date it saved. */
		saved: (gameDate: string) => {
			const reached = crossed(gameDate);
			if (!reached) return;
			month = reached;
			const skipped = waiting;
			waiting = read(reached);
			if (skipped) {
				// Its turn is this month's now (#1837).
				drop(skipped);
				return;
			}
			// With no copy under way it is this month's turn: none can skip it.
			const first = pending++ === 0 && !blocked ? takeWaiting() : undefined;
			copying = copying
				.then(() => {
					const next = first ?? takeWaiting();
					return next && publish(next);
				})
				.catch((error: unknown) => {
					// Only the disk's reasons reach the player (#1367). A busy
					// career or an unknown error is logged and retried next month.
					if (!closed) failed = saveFailure(error) ?? failed;
					onError(error);
				})
				.finally(() => {
					pending--;
				});
		},
		/** Settles when the copies started so far are written or have failed. */
		settled: () => copying,
		/** Whether a copy is being written, and why the last one failed (#1367). */
		status: (): CareerCopyStatus => ({ copying: pending > 0, failed }),
		/** The career closed: skip copies still queued for writing. */
		close: () => {
			closed = true;
			for (const reader of readers) reader.close(reader === publishing);
			const queued = takeWaiting();
			if (queued) drop(queued);
		},
	};
}

// The safety copies: `safety` before a restore, which restoring it undoes
// (#809), and `safety-migrate` before a build migrates or upgrades the career
// (B2). Each keeps only its last copy, so a migration never replaces the undo.
// They are written plain, before the file is replaced, and `packCopy`
// compresses them once it has been (#1452): nobody waits for that.

/** Writes a copy of the closed career at `path` to `to`, an empty file. */
const copyCareer = (path: string, to: string) => {
	const db = new DatabaseSync(path);
	try {
		db.prepare("VACUUM INTO ?").run(to);
	} finally {
		db.close();
	}
};

/** Copies the closed career before replacing it. */
function safetyCopy(path: string, dir: string, beforePublish?: () => void) {
	mkdirSync(dir, { recursive: true });
	writeAtomic(join(dir, "safety.sqlite"), (to) => {
		copyCareer(path, to);
		beforePublish?.();
	});
}

/**
 * Runs `open`, which migrates the closed career at `path` in one transaction
 * and calls `publish` just before its commit. The copy of the career as it was
 * takes the place of the last one only then (#2070): a career that does not
 * open keeps the copy it had, and so does one whose new copy is not `isGood`.
 * A process killed at any point leaves no migrated career without its copy.
 */
export function withMigrationCopy<T>(
	path: string,
	dir: string,
	isGood: (copy: string) => boolean,
	open: (publish: () => void) => T,
): T {
	mkdirSync(dir, { recursive: true });
	const target = join(dir, "safety-migrate.sqlite");
	const copy = claimTemporary(target);
	try {
		copyCareer(path, copy);
		return open(() => {
			if (!existsSync(target) || isGood(copy)) finish(copy, target);
		});
	} finally {
		// Nothing is left there once it is published.
		removeFiles(copy);
	}
}

/** The name of a copy: a safety copy or `month-AAAA-MM`, never a path. */
const COPY = /^(safety|safety-migrate|month-\d{4}-(0[1-9]|1[0-2]))$/;

/** A copy that reads as a career, and whether that career was ironman. */
export interface Copy extends CareerBackup {
	readonly ironman: boolean;
}

/** Whether the file passes SQLite's `quick_check`. */
export const passes = (db: DatabaseSync) => {
	const check = db.prepare("PRAGMA quick_check").all();
	return check.length === 1 && check[0]?.quick_check === "ok";
};

/** A compressed copy whose label is damaged: only unpacking it tells more. */
export type Unlabelled = Pick<Copy, "copy" | "savedAt"> & {
	readonly gameDate?: undefined;
};

type CopyMeta = ReturnType<typeof readMeta> | "unlabelled";

/** The meta of the career a copy holds: a compressed one is not unpacked. */
const copyMeta = (path: string): CopyMeta =>
	isPacked(path)
		? (metaOf(readLabel(path)?.meta) ?? "unlabelled")
		: readCareer(path, readMeta);

/**
 * The copies in `dir` whose meta reads as a career's, or may once unpacked,
 * the last written first. Half-written copies, links and other files are not
 * copies. `attempt` decides whether a copy the disk cannot read is left out
 * or throws.
 */
export function copiesIn(
	dir: string,
	attempt: (read: () => CopyMeta) => CopyMeta,
): (Copy | Unlabelled)[] {
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith(".sqlite"))
		.map((entry) => entry.name.slice(0, -".sqlite".length))
		.filter((copy) => COPY.test(copy))
		.flatMap((copy) => {
			const path = join(dir, `${copy}.sqlite`);
			const meta = attempt(() => copyMeta(path));
			if (!meta) return [];
			const savedAt = statSync(path).mtime.toISOString();
			if (meta === "unlabelled") return [{ copy, savedAt }];
			return [
				{ copy, gameDate: meta.gameDate, savedAt, ironman: meta.ironman },
			];
		})
		.sort(
			(a, b) =>
				b.savedAt.localeCompare(a.savedAt) ||
				(a.copy < b.copy ? 1 : a.copy > b.copy ? -1 : 0),
		);
}

/** The file of the copy `copy` in `dir`; a name that is no copy's has none. */
export const copyPath = (dir: string, copy: string) =>
	COPY.test(copy) ? join(dir, `${copy}.sqlite`) : undefined;

/**
 * Puts `staged`, the career a copy of `dir` holds, in the place of the closed
 * career at `path` (B4). The career first becomes the safety copy, unless it
 * is damaged (`keep` false). A copy that fails its check replaces nothing.
 */
export function restoreCopy({
	path,
	dir,
	staged,
	keep,
	validate,
}: {
	path: string;
	dir: string;
	staged: string;
	keep: boolean;
	validate: (part: string) => void;
}) {
	let previous: ReturnType<typeof parkSafety>;
	writeAtomic(
		path,
		(part) => {
			finish(staged, part);
			validate(part);
			if (keep) {
				safetyCopy(path, dir, () => {
					previous = parkSafety(dir, part);
				});
			}
			// A journal left by the career would be read into the copy.
			for (const journal of JOURNALS)
				rmSync(`${path}${journal}`, { force: true });
		},
		() => previous?.rollback(),
	);
	previous?.discard();
}
