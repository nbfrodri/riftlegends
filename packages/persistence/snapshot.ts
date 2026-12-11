import { randomUUID } from "node:crypto";
import { open } from "node:fs/promises";
import { backup, DatabaseSync } from "node:sqlite";
import { Worker } from "node:worker_threads";

// #1200: copying a career without holding a command back. A copy
// written in one go (SQLite's `backup()`, synced once at the end) left tens
// of MB for the disk to write, and the next command's sync waited behind them.
// Serialize off the core's thread, then write 1 MB at a time, syncing each
// part before the next. The snapshot holds the career in memory meanwhile.

/** Bytes per write of a copy; each is synced before the next. */
const PART = 1024 * 1024;

/**
 * How long the worker's connection waits for a lock on the career (ms), by
 * default. Past it the snapshot fails with SQLITE_BUSY. A monthly copy then
 * fails like any other: it goes to `onCopyError` and the next month copies
 * again; the core is not to blame, nor the disk, so the player is not told.
 * An export says the career could not be written, as a file another program
 * holds (#1406, #1160).
 */
export const LOCK_TIMEOUT = 5_000;

/**
 * The worker opens the database read-only, serializes it and transfers the
 * bytes. It is evaluated, so it needs no entry of its own in the app's build.
 */
const WORKER = `
const { parentPort, workerData } = require("node:worker_threads");
const { DatabaseSync } = require("node:sqlite");
const db = new DatabaseSync(workerData.path, {
	readOnly: true,
	timeout: workerData.timeout,
});
let bytes;
try {
	bytes = db.serialize();
} finally {
	db.close();
}
parentPort.postMessage(bytes, [bytes.buffer]);
`;

/**
 * The career at `path` as its bytes, read off the core's thread. Also the
 * export's copy (#1406): SQLite's `backup()` in Node rejects with «not an
 * error» when its first step finds the career locked, and never waits.
 */
export const snapshot = (path: string, timeout = LOCK_TIMEOUT) =>
	new Promise<Uint8Array>((resolve, reject) => {
		const worker = new Worker(WORKER, {
			eval: true,
			workerData: { path, timeout },
		});
		worker.once("message", resolve);
		worker.once("error", reject);
		worker.once("exit", (code) =>
			reject(new Error(`The snapshot worker exited with code ${code}`)),
		);
	});

/** Writes `bytes` to `path` a part at a time, each synced before the next. */
async function writePaced(path: string, bytes: Uint8Array) {
	const file = await open(path, "w");
	try {
		for (let at = 0; at < bytes.byteLength; at += PART) {
			const part = bytes.subarray(at, at + PART);
			for (let done = 0; done < part.byteLength; ) {
				const { bytesWritten } = await file.write(part, done);
				done += bytesWritten;
			}
			await file.datasync();
		}
	} finally {
		await file.close();
	}
}

/** Copies the career at `career` to `path` without holding the core back. */
export const copyPaced = async (career: string, path: string) =>
	writePaced(path, await snapshot(career));

/**
 * Pin the committed WAL view now (#1470). The caller can queue the copy and
 * must release the reader even if it drops the copy. A lock conflict fails
 * immediately so this step cannot hold a save waiting for a lock.
 */
export function pinCopy(career: string) {
	const source = new DatabaseSync(career, { readOnly: true, timeout: 0 });
	const close = () => {
		if (source.isOpen) source.close();
	};
	try {
		source.exec("BEGIN");
		// BEGIN is deferred: the first read fixes the WAL view.
		source.prepare("SELECT id FROM meta").get();
	} catch (error) {
		close();
		throw error;
	}

	return {
		write: async (path: string) => {
			// SQLite's thread-pool backup reads the pinned connection. A named
			// in-memory database lets the serializer worker open the result
			// without an intermediate disk write. Keep it open until then.
			const uri = `file:rift-backup-${randomUUID()}?mode=memory&cache=shared`;
			const memory = new DatabaseSync(uri);
			let bytes: Uint8Array;
			try {
				await backup(source, uri);
				close();
				bytes = await snapshot(uri);
			} finally {
				memory.close();
			}
			await writePaced(path, bytes);
		},
		close,
	};
}
