import { randomBytes } from "node:crypto";
import { closeSync, fsyncSync, openSync, renameSync, rmSync } from "node:fs";
import { open, rename } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

// #973: the one way the app writes a file it must not leave half written:
// exports, the copies of a career and main's settings. It writes under a
// temporary name of its own and renames it once whole and synced. It removes
// only what it created: a name that might be the user's file, such as
// `<target>.part`, is never used, so it is never deleted.

/** The files SQLite may keep next to a database while it writes. */
const JOURNALS = ["-wal", "-shm", "-journal"] as const;

/** Creates an empty file with a new name next to `target`, or throws. */
const claimTemporary = (target: string) => {
	const name = `.${basename(target)}.${randomBytes(8).toString("hex")}.tmp`;
	const path = join(dirname(target), name);
	// `wx`: a file already there is never taken over.
	closeSync(openSync(path, "wx"));
	return path;
};

const finish = (temporary: string, target: string) => {
	const fd = openSync(temporary, "r+");
	try {
		fsyncSync(fd);
	} finally {
		closeSync(fd);
	}
	renameSync(temporary, target);
};

/** As `finish`, without holding the event loop while the disk syncs. */
const finishAsync = async (temporary: string, target: string) => {
	const file = await open(temporary, "r+");
	try {
		await file.sync();
	} finally {
		await file.close();
	}
	await rename(temporary, target);
};

/** Removes the temporary and the journals SQLite may have made for it. */
const drop = (temporary: string) => {
	for (const suffix of JOURNALS)
		rmSync(`${temporary}${suffix}`, { force: true });
	rmSync(temporary, { force: true });
};

/**
 * Writes `target` atomically: `write` fills a new empty file in the same
 * folder, which is synced and renamed to `target`. If anything fails, the
 * temporary file and its journals are removed and `target` stays as it was.
 * An async `write` makes it async.
 */
export function writeAtomic(
	target: string,
	write: (temporary: string) => Promise<void>,
): Promise<void>;
export function writeAtomic(
	target: string,
	write: (temporary: string) => void,
): void;
export function writeAtomic(
	target: string,
	write: (temporary: string) => void | Promise<void>,
): void | Promise<void> {
	const temporary = claimTemporary(target);
	const fail = (error: unknown): never => {
		drop(temporary);
		throw error;
	};
	try {
		const written = write(temporary);
		if (written instanceof Promise)
			return written.then(() => finishAsync(temporary, target)).catch(fail);
		finish(temporary, target);
	} catch (error) {
		fail(error);
	}
}
