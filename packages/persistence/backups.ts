import {
	closeSync,
	copyFileSync,
	existsSync,
	fsyncSync,
	mkdirSync,
	openSync,
	readdirSync,
	renameSync,
	rmSync,
	statSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { CareerBackup } from "@rift-legends/contracts";
import { inspect, readMeta } from "./meta";
import type { CareerStore } from "./store";

// The copies of a career (plan 28, #808), in `backups/<id>/`: one when the
// game reaches a new month, the last 3 kept, and a safety copy before a build
// replaces the career's file. A copy is written under a temporary name and
// renamed once whole, so a failed copy never takes a copy's name. A copy can
// take the career's place again (#809).

/** Monthly copies kept: the next one deletes the oldest (P1). */
const MONTHS_KEPT = 3;
const MONTHLY = /^month-\d{4}-\d{2}\.sqlite$/;

/** The month of a game date (`2026-02-01` is `2026-02`), if it is one. */
const monthOf = (gameDate: string) =>
	/^(\d{4}-\d{2})-\d{2}$/.exec(gameDate)?.[1];

/** The file of a copy while it is written; `keep` gives it its name. */
const partFile = (dir: string, name: string) => {
	mkdirSync(dir, { recursive: true });
	const path = join(dir, `${name}.part`);
	rmSync(path, { force: true });
	return {
		path,
		keep: () => renameSync(path, join(dir, name)),
		drop: () => rmSync(path, { force: true }),
	};
};

/**
 * The monthly copies of an open career whose file is at the game date
 * `gameDate`. After each save, a save that reaches another month starts a
 * copy, named by that month: one command that crosses two months makes one
 * copy. A copy that fails goes to `onError`; the saved command stays. Once
 * the career closes, a pending or running copy is dropped without an error:
 * the next month copies again.
 */
export function monthlyCopies(
	dir: string,
	store: CareerStore,
	gameDate: string,
	onError: (error: unknown) => void,
) {
	let month = monthOf(gameDate);
	let copying = Promise.resolve();
	let closed = false;

	const copy = async (to: string) => {
		if (closed) return;
		const file = partFile(dir, `month-${to}.sqlite`);
		try {
			await store.copy(file.path);
			file.keep();
		} catch (error) {
			file.drop();
			if (closed) return;
			throw error;
		}
		const months = readdirSync(dir)
			.filter((name) => MONTHLY.test(name))
			.sort();
		for (const old of months.slice(0, -MONTHS_KEPT))
			rmSync(join(dir, old), { force: true });
	};

	return {
		/** Call after a save is on disk, with the game date it saved. */
		saved: (gameDate: string) => {
			const reached = monthOf(gameDate);
			if (!reached || reached === month) return;
			month = reached;
			copying = copying.then(() => copy(reached)).catch(onError);
		},
		/** Settles when the copies started so far are written or have failed. */
		settled: () => copying,
		/** The career closed: copies not yet written are dropped. */
		close: () => {
			closed = true;
		},
	};
}

/**
 * The safety copies: `safety` before a restore, which restoring it undoes
 * (#809), and `safety-migrate` before a build migrates or upgrades the career
 * (B2). Each keeps only its last copy, so a migration never replaces the undo.
 */
export type SafetyCopy = "safety" | "safety-migrate";

/**
 * Copies the closed career at `path` to `dir/<name>.sqlite`. It is
 * synchronous: the career is not replaced until its copy is on disk.
 */
export function safetyCopy(path: string, dir: string, name: SafetyCopy) {
	const file = partFile(dir, `${name}.sqlite`);
	try {
		const db = new DatabaseSync(path);
		try {
			db.prepare("VACUUM INTO ?").run(file.path);
		} finally {
			db.close();
		}
		const fd = openSync(file.path, "r+");
		try {
			fsyncSync(fd);
		} finally {
			closeSync(fd);
		}
		file.keep();
	} catch (error) {
		file.drop();
		throw error;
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

/**
 * The copies in `dir` whose meta reads as a career's, the last written first.
 * Half-written copies, links and other files are not copies.
 */
export function copiesIn(dir: string): Copy[] {
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith(".sqlite"))
		.map((entry) => entry.name.slice(0, -".sqlite".length))
		.filter((copy) => COPY.test(copy))
		.flatMap((copy) => {
			const path = join(dir, `${copy}.sqlite`);
			const meta = inspect(path, readMeta);
			if (!meta) return [];
			const savedAt = statSync(path).mtime.toISOString();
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

/**
 * Puts the copy `copy` of `dir` in the place of the closed career at `path`
 * (B4). The career first becomes the safety copy, unless it is damaged
 * (`keep` false). A copy that fails its check replaces nothing.
 */
export function restoreCopy(
	path: string,
	dir: string,
	copy: string,
	keep: boolean,
	refuse: () => Error,
) {
	if (!COPY.test(copy)) throw refuse();
	// Named like an unfinished import, so a crash leaves nothing at startup.
	const part = `${path}.part`;
	const drop = () => {
		for (const journal of ["", "-wal", "-shm", "-journal"])
			rmSync(`${part}${journal}`, { force: true });
	};
	try {
		copyFileSync(join(dir, `${copy}.sqlite`), part);
		if (!inspect(part, (db) => passes(db) && readMeta(db) !== undefined))
			throw refuse();
		// The copy is read first: restoring `safety` swaps the two.
		if (keep) safetyCopy(path, dir, "safety");
		// A journal left by the career would be read into the copy.
		for (const journal of ["-wal", "-shm", "-journal"])
			rmSync(`${path}${journal}`, { force: true });
		renameSync(part, path);
	} catch (error) {
		drop();
		throw error;
	}
}
