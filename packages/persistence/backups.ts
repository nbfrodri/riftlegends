import {
	closeSync,
	fsyncSync,
	mkdirSync,
	openSync,
	readdirSync,
	renameSync,
	rmSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { CareerStore } from "./store";

// The copies of a career (plan 28, #808), in `backups/<id>/`: one when the
// game reaches a new month, the last 3 kept, and a safety copy before a build
// replaces the career's file. A copy is written under a temporary name and
// renamed once whole, so a failed copy never takes a copy's name.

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
 * Copies the closed career at `path` to `dir/safety.sqlite`, before a build
 * migrates or upgrades it (B2). Only the last safety copy is kept. It is
 * synchronous: the career is not replaced until its copy is on disk.
 */
export function safetyCopy(path: string, dir: string) {
	const file = partFile(dir, "safety.sqlite");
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
