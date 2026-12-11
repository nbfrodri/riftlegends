import { open } from "node:fs/promises";
import { Worker } from "node:worker_threads";

// #1200: the monthly copy of a career without holding a command back. A copy
// written in one go (SQLite's `backup()`, synced once at the end) left tens
// of MB for the disk to write, and the next command's sync waited behind
// them: half a second on a slow disk. The copy is a snapshot taken by a
// worker thread on its own read-only connection, so the core's thread never
// waits for it, written 1 MB at a time with each part synced before the next.
// The snapshot holds the whole career in memory until it is written.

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
 * The worker, as a script of its own: it reads the career's file through a
 * read-only connection (WAL lets the core write meanwhile), serializes it
 * and hands the bytes over without copying them. It is evaluated, not a
 * module, so it needs no entry of its own in the app's build.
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
