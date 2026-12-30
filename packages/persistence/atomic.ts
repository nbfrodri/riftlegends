import { randomBytes } from "node:crypto";
import {
	closeSync,
	existsSync,
	fsyncSync,
	openSync,
	readdirSync,
	renameSync,
	rmSync,
} from "node:fs";
import { open, rename } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

// #973: the one way the app writes a file it must not leave half written:
// exports, the copies of a career and main's settings. It writes under a
// temporary name of its own and renames it once whole and synced. It removes
// only what it created: a name that might be the user's file, such as
// `<target>.part`, is never used, so it is never deleted.

/** Windows refuses a rename onto a file another write is replacing at that
 * moment, or a read of one an antivirus holds; it clears up in milliseconds,
 * so it is tried again. */
const BUSY = new Set(["EPERM", "EACCES", "EBUSY"]);
const TRIES = 10;
const isBusy = (error: unknown) =>
	typeof error === "object" &&
	error !== null &&
	"code" in error &&
	typeof error.code === "string" &&
	BUSY.has(error.code);
/** Waits `ms` without a timer, for the sync path. */
const pause = (ms: number) =>
	Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Runs `run` again while another program holds the file, for half a second. */
export const retryingBusy = <T>(run: () => T): T => {
	for (let attempt = 1; ; attempt++) {
		try {
			return run();
		} catch (error) {
			if (!isBusy(error) || attempt >= TRIES) throw error;
			pause(attempt * 10);
		}
	}
};

const renameRetrying = (from: string, to: string) =>
	retryingBusy(() => renameSync(from, to));

const renameRetryingAsync = async (from: string, to: string) => {
	for (let attempt = 1; ; attempt++) {
		try {
			return await rename(from, to);
		} catch (error) {
			if (!isBusy(error) || attempt >= TRIES) throw error;
			await new Promise((resolve) => setTimeout(resolve, attempt * 10));
		}
	}
};

/** The files SQLite may keep next to a database while it writes. */
const JOURNALS = ["-wal", "-shm", "-journal"] as const;

/** A temporary of `.<target>.<16 hex>.tmp`, or one of its journals. */
const TEMPORARY = /^\.(.+)\.[0-9a-f]{16}\.tmp(?:-wal|-shm|-journal)?$/;

// A new host can sweep the folder while the old host still publishes a copy.
const writing = new Set<string>();
export const isWriting = (path: string) => writing.has(path);

/** Creates an empty file with a new name next to `target`, or throws. */
export const claimTemporary = (target: string) => {
	const name = `.${basename(target)}.${randomBytes(8).toString("hex")}.tmp`;
	const path = join(dirname(target), name);
	// `wx`: a file already there is never taken over.
	closeSync(openSync(path, "wx"));
	return path;
};

/** Syncs the file or folder at `path`, which is open only meanwhile. */
const sync = (path: string, flags: string) => {
	const fd = openSync(path, flags);
	try {
		fsyncSync(fd);
	} finally {
		closeSync(fd);
	}
};

/**
 * A rename is on disk once its folder is synced (#1365): a power cut could
 * undo it otherwise. Windows cannot open a folder, and needs no sync for it.
 */
const syncsFolders = () => process.platform !== "win32";

/**
 * Syncs the folder of a file just renamed into place, if the disk can. The
 * file is already published, so a folder the disk cannot sync (`EINVAL`,
 * `EACCES`, `ENOTSUP` on some file systems) never fails the write.
 */
const syncFolder = (target: string) => {
	if (!syncsFolders()) return;
	try {
		sync(dirname(target), "r");
	} catch {
		// Best effort: the rename is done.
	}
};

/**
 * Publishes `temporary` as `target`: syncs it, renames it and syncs the
 * folder, so a power cut leaves either file whole and under its name.
 */
export const finish = (temporary: string, target: string) => {
	sync(temporary, "r+");
	renameRetrying(temporary, target);
	syncFolder(target);
};

/** As `sync`, without holding the event loop while the disk syncs. */
const syncAsync = async (path: string, flags: string) => {
	const file = await open(path, flags);
	try {
		await file.sync();
	} finally {
		await file.close();
	}
};

/** As `finish`, without holding the event loop while the disk syncs. */
const finishAsync = async (temporary: string, target: string) => {
	await syncAsync(temporary, "r+");
	await renameRetryingAsync(temporary, target);
	if (syncsFolders())
		// Best effort, as `syncFolder`: the rename is done.
		await syncAsync(dirname(target), "r").catch(() => {});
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
 * An async `write` makes it async. A synchronous caller can undo a companion
 * write before cleanup. If that fails too, leave the temporary for recovery.
 */
export function writeAtomic(
	target: string,
	write: (temporary: string) => Promise<void>,
): Promise<void>;
export function writeAtomic(
	target: string,
	write: (temporary: string) => void,
	rollback?: () => void,
): void;
export function writeAtomic(
	target: string,
	write: (temporary: string) => void | Promise<void>,
	rollback?: () => void,
): void | Promise<void> {
	const temporary = claimTemporary(target);
	const fail = (error: unknown): never => {
		drop(temporary);
		throw error;
	};
	try {
		const written = write(temporary);
		// A thenable, not `instanceof Promise`: a promise from another realm counts too.
		if (written && typeof written.then === "function") {
			writing.add(temporary);
			return written
				.then(() => finishAsync(temporary, target))
				.catch(fail)
				.finally(() => writing.delete(temporary));
		}
		finish(temporary, target);
	} catch (error) {
		rollback?.();
		fail(error);
	}
}

/**
 * Runs `run` with a temporary of `target` that no sweep takes meanwhile. It is
 * removed at the end, unless `run` has published it.
 */
export async function withTemporary<T>(
	target: string,
	run: (temporary: string) => Promise<T>,
): Promise<T> {
	const temporary = claimTemporary(target);
	writing.add(temporary);
	try {
		return await run(temporary);
	} finally {
		drop(temporary);
		writing.delete(temporary);
	}
}

/**
 * Removes the temporaries of `target` a killed process left (#1366): regular
 * files named as `writeAtomic` names them, and their journals. Call it before
 * anything writes `target`, as at the start of the app. It never throws: a
 * temporary it cannot remove is logged and stays, and the start goes on.
 */
export function removeTemporaries(target: string) {
	const dir = dirname(target);
	const ours = (name: string) => TEMPORARY.exec(name)?.[1] === basename(target);
	const logged = (what: string, run: () => void) => {
		try {
			run();
		} catch (error) {
			console.error(`Could not sweep ${what}`, error);
		}
	};
	logged(dir, () => {
		if (!existsSync(dir)) return;
		// A `Dirent` of a link or a folder is not a file: it stays.
		for (const entry of readdirSync(dir, { withFileTypes: true }))
			if (entry.isFile() && ours(entry.name)) {
				const path = join(dir, entry.name);
				logged(path, () => rmSync(path, { force: true }));
			}
	});
}
