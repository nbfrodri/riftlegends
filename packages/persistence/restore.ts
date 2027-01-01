import { dirname } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { CareerHealth } from "@rift-legends/contracts";
import { claimTemporary, withTemporary } from "./atomic";
import {
	type Copy,
	copiesIn,
	copyPath,
	passes,
	restoreCopy,
	type Unlabelled,
} from "./backups";
import type { careerCopies } from "./copies";
import {
	CareerFileError,
	type damageMarks,
	inspectOrBusy,
	isDamage,
	readingCareer,
	unlessDamaged,
	unlessLocked,
} from "./damage";
import { isLocked, rethrowReadFailure, saveFailure } from "./failure";
import { recoverCopies, removeFiles } from "./leftovers";
import type { CareerLibrary } from "./library";
import { isNewer, readCareer, readMeta } from "./meta";
import { unpackCopy } from "./packed";
import { areProjectionsUpToDate } from "./projections";
import { copyAhead } from "./read-ahead";
import { MIGRATIONS } from "./schema";
import { type CareerStore, openCareer, storeOf } from "./store";
import { checkImport, forgetProjections, isRestorable } from "./transfer";

const shouldRefuse = (
	error: unknown,
	opened: boolean,
	restoring: boolean,
): boolean => {
	if (isLocked(error) || saveFailure(error)) return false;
	if (error instanceof CareerFileError && error.code === "career-too-new")
		return false;
	// Only damage the reader finds makes a copy unknown: a lock or a
	// bug of the reader is no verdict on the copy (#1549).
	return !opened || (restoring && isDamage(error));
};

/** Reads a career whose caller has no check of its own for the records. */
const onlyReads = (store: CareerStore) => {
	for (const _ of store.load().closedSeries) {
		// Reading each row is the check: it throws if one is not a series row.
	}
};

interface Probe {
	/** The career a copy is restored to; none for an import. */
	readonly restoreTo?: string;
	readonly accept: ((store: CareerStore) => void) | undefined;
}

const refusal = (id: string, { restoreTo }: Probe) =>
	new CareerFileError(restoreTo ? "unknown-backup" : "career-invalid", id);

/** Opens the staged file and reads it as the game would. */
const openStaged = (
	part: string,
	id: string,
	to: Probe,
	{ keepSchema }: { keepSchema: boolean },
) => {
	const { restoreTo, accept } = to;
	// Preserve the original schema for the pre-migration backup on open.
	const probe = restoreTo && keepSchema ? claimTemporary(restoreTo) : part;
	let store: CareerStore | undefined;
	try {
		if (probe !== part) copyAhead(part, probe);
		if (!restoreTo) forgetProjections(part);
		store = openCareer(probe);
		accept?.(store);
		// The staged file is the one the career opens next (#1978). Only the
		// caller's check vouches for its closed seasons.
		if (probe === part && accept !== onlyReads) store.rememberChecked();
	} catch (error) {
		if (shouldRefuse(error, store !== undefined, !!restoreTo)) {
			// It may be a bug of the migration or the rebuild (#1160).
			if (!isDamage(error))
				console.error(`Could not open a copy of ${id}`, error);
			throw refusal(id, to);
		}
		throw error;
	} finally {
		try {
			store?.close();
		} finally {
			if (probe !== part) removeFiles(probe);
		}
	}
};

const probeStaged = (part: string, id: string, probe: Probe) => {
	const checked = checkImport(part);
	if (checked.status === "career-too-new")
		throw new CareerFileError(checked.status, id);
	if (checked.status !== "ok") throw refusal(id, probe);
	openStaged(part, id, probe, { keepSchema: checked.upgrade });
	return checked.name;
};

/**
 * Validates the staged file before it is published or touches `safety`. A
 * lock on it is `career-busy`: no verdict on what it holds (#1835).
 */
export const probeCareer = (part: string, id: string, probe: Probe) =>
	unlessLocked(id, () => probeStaged(part, id, probe));

/** What reading the career's file finds before opening it. */
interface Found {
	readonly meta: NonNullable<ReturnType<typeof readMeta>>;
	/** Opening it migrates it or brings its projections up from its facts. */
	readonly writes: boolean;
	/** A restore would not take a copy of it (#1948). */
	readonly lost: boolean;
}

const isUnknownBackup = (error: unknown) =>
	error instanceof CareerFileError && error.code === "unknown-backup";

export function careerRecovery(
	fileOf: (id: string) => string,
	existing: (id: string) => string,
	backupsOf: (id: string) => string,
	{
		ahead,
		exclusive,
		packLater,
	}: Pick<ReturnType<typeof careerCopies>, "ahead" | "exclusive" | "packLater">,
	damaged: ReturnType<typeof damageMarks>,
): Pick<CareerLibrary, "backups" | "check" | "restore"> {
	/** Runs `run` on a throwaway copy of `source`, which stays as it is. */
	const onCopy = (id: string, source: string, run: (part: string) => void) => {
		const part = claimTemporary(fileOf(id));
		try {
			copyAhead(source, part);
			run(part);
		} finally {
			removeFiles(part);
		}
	};

	/**
	 * Runs `run` on the career that the copy `copy` holds, unpacked to a
	 * throwaway file; a damaged copy is `unknown-backup`.
	 */
	const onUnpacked = (
		id: string,
		copy: string,
		run: (staged: string) => void,
	) =>
		withTemporary(fileOf(id), async (staged) => {
			const from = copyPath(backupsOf(id), copy);
			if (!from || !(await unpackCopy(from, staged)))
				throw new CareerFileError("unknown-backup", id);
			run(staged);
		});

	/** Opens the career as the game does, on a copy if that would write it. */
	const tryOpening = (
		id: string,
		{ writes }: Found,
		accept: (store: CareerStore) => void,
	) => {
		const path = fileOf(id);
		if (writes)
			onCopy(id, path, (part) => openCareer(part, MIGRATIONS, accept).close());
		else readCareer(path, (db) => accept(storeOf(db)));
	};

	/** How opening it would find the career, without stamping or migrating it. */
	const openingOf = (
		id: string,
		found: Found | undefined,
		accept: (store: CareerStore) => void,
	): CareerHealth => {
		if (!found) return "damaged";
		try {
			unlessLocked(id, () => tryOpening(id, found, accept));
			return "ok";
		} catch (error) {
			if (isDamage(error)) return "damaged";
			if (error instanceof CareerFileError && error.code === "career-too-new")
				return "too-new";
			rethrowReadFailure(error);
			// What a migration or a rebuild throws is a bug if the file is sound
			// (#2070). If it is not, the file is to blame.
			if (found.writes && found.lost && !(error instanceof CareerFileError))
				return "damaged";
			throw error;
		}
	};

	/** A copy with a damaged label, as the career it holds tells, if it does. */
	const labelled = async (id: string, { copy, savedAt }: Unlabelled) => {
		let found: Copy[] = [];
		await onUnpacked(id, copy, (staged) => {
			const meta = inspectOrBusy(id, staged, readMeta);
			if (!meta) return;
			const { gameDate, ironman } = meta;
			found = [{ copy, savedAt, gameDate, ironman }];
		}).catch((error: unknown) => {
			if (!isUnknownBackup(error)) throw error;
		});
		return found;
	};

	/** The copies of `id`. One the disk cannot read throws: it may be the last. */
	const copiesOf = async (id: string) => {
		const copies: Copy[] = [];
		for (const copy of copiesIn(backupsOf(id), (read) =>
			unlessLocked(id, () => unlessDamaged(read)),
		))
			copies.push(
				...(copy.gameDate === undefined ? await labelled(id, copy) : [copy]),
			);
		return copies;
	};

	/** Whether the career or one of its copies is ironman (B5). */
	const isIronman = (
		meta: { ironman: boolean } | undefined,
		copies: readonly { ironman: boolean }[],
	) => meta?.ironman === true || copies.some((copy) => copy.ironman);

	/**
	 * Whether a newer app's career of this schema lacks rows it wrote. What
	 * they say of its rules is not for this build to judge.
	 */
	const lacksRows = (db: DatabaseSync) => {
		try {
			onlyReads(storeOf(db));
			return false;
		} catch (error) {
			if (isDamage(error)) return true;
			throw error;
		}
	};

	/**
	 * What a restore does with the career: only one that restoring its safety
	 * copy would bring back is kept, and any other is `damaged` (#1948). The
	 * list and ironman go by whether it opens: an ironman career that is not
	 * damaged restores nothing.
	 */
	const examine = (id: string, accept: (store: CareerStore) => void) => {
		const path = existing(id);
		ahead(id);
		const found = inspectOrBusy(id, path, (db) => {
			const meta = passes(db) ? readMeta(db) : undefined;
			const row = db
				.prepare("SELECT schema_version, sim_version FROM meta")
				.get();
			if (!meta || !row) return undefined;
			const newer = isNewer(row);
			const lost =
				!isRestorable(db) || (newer && meta.status === "ok" && lacksRows(db));
			// What a newer app wrote is not opened: its tables are not judged.
			const writes =
				!newer && (meta.status === "upgrade" || !areProjectionsUpToDate(db));
			return { meta, newer, lost, writes };
		});
		const meta = found?.meta;
		// As opening it does: what a newer app wrote is never called damaged.
		const opening = found?.newer ? "too-new" : openingOf(id, found, accept);
		if (opening === "damaged") damaged.mark(id, path);
		else damaged.clear(id);
		if (opening !== "damaged" && meta?.ironman)
			throw new CareerFileError("ironman", id);
		const health: CareerHealth = found?.lost ? "damaged" : opening;
		return { meta, health };
	};

	/**
	 * Whether the career stays, as the safety copy, its copies, and whether it
	 * may restore only the last valid one: it was ironman and is damaged.
	 */
	const recoveryOf = async (
		id: string,
		accept: (store: CareerStore) => void,
	) => {
		const { meta, health } = examine(id, accept);
		const keep = health !== "damaged";
		const copies = await copiesOf(id);
		return { keep, copies, onlyLast: !keep && isIronman(meta, copies) };
	};

	/** The first of `copies` that a restore would take. */
	const firstValid = async (
		id: string,
		copies: readonly Copy[],
		accept: (store: CareerStore) => void,
	) => {
		const probe = { restoreTo: fileOf(id), accept };
		for (const copy of copies) {
			try {
				await onUnpacked(id, copy.copy, (part) => {
					probeCareer(part, id, probe);
				});
				return copy;
			} catch (error) {
				if (!(error instanceof CareerFileError) || error.code === "career-busy")
					throw error;
			}
		}
		return undefined;
	};

	return {
		backups: async (id, accept = onlyReads) => {
			// Only an ironman career needs the costly read of `recoveryOf`.
			const path = existing(id);
			recoverCopies(dirname(path), id);
			const meta = inspectOrBusy(id, path, readMeta);
			let copies = await copiesOf(id);
			if (isIronman(meta, copies)) {
				const { onlyLast, ...recovery } = await recoveryOf(id, accept);
				const last =
					onlyLast && (await firstValid(id, recovery.copies, accept));
				copies = onlyLast
					? recovery.copies.filter((copy) => copy === last)
					: recovery.copies;
			}
			return copies.map(({ ironman: _, ...backup }) => backup);
		},

		check: (id, accept = onlyReads) =>
			readingCareer(id, () => examine(id, accept).health),

		restore: (id, copy, accept = onlyReads) =>
			exclusive(id, async (path) => {
				recoverCopies(dirname(path), id);
				const { keep, copies, onlyLast } = await recoveryOf(id, accept);
				const index = copies.findIndex((backup) => backup.copy === copy);
				if (index < 0) throw new CareerFileError("unknown-backup", id);
				// The copy itself is checked below, once it is staged.
				if (onlyLast && (await firstValid(id, copies.slice(0, index), accept)))
					throw new CareerFileError("ironman", id);
				await onUnpacked(id, copy, (staged) =>
					unlessLocked(id, () =>
						restoreCopy({
							path,
							dir: backupsOf(id),
							staged,
							keep,
							validate: (part) =>
								probeCareer(part, id, { restoreTo: path, accept }),
						}),
					),
				);
				damaged.clear(id);
				if (keep) packLater(id, "safety");
			}),
	};
}
