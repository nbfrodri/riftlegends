import { open } from "node:fs/promises";
import { Worker } from "node:worker_threads";

// #1200: serialize off the core's thread, then write 1 MB at a time,
// syncing each part before the next so saves do not wait behind the
// whole copy's writes.
const PART = 1024 * 1024;

/** How long an export waits for a lock on the career (ms, #1406). */
export const LOCK_TIMEOUT = 5_000;

export class SnapshotTooLarge extends Error {}

// Bound the next write's wait for the worker to start and pin the month.
// Monthly readers use the same lock timeout; missing the pin drops the copy.
const PIN_TIMEOUT = 100;

const Pin = { pending: 0, pinned: 1, abandoned: 2 };
const Reader = { pending: 0, reading: 1, closed: 2 };

/** The evaluated worker needs no entry of its own in the app's build. */
const WORKER = `
const { parentPort, workerData } = require("node:worker_threads");
const { DatabaseSync } = require("node:sqlite");
const { path, timeout, flag: pin, Pin, Reader } = workerData;
function read() {
	if (pin && Atomics.load(pin, 0) !== Pin.pending) return;
	let db;
	let bytes;
	try {
		db = new DatabaseSync(path, { readOnly: true, timeout });
		if (pin || workerData.maxBytes !== undefined) db.exec("BEGIN");
		if (workerData.maxBytes !== undefined) {
			// Count the same pages serialize will read, including the WAL.
			const { page_count } = db.prepare("PRAGMA page_count").get();
			const { page_size } = db.prepare("PRAGMA page_size").get();
			if (page_count * page_size > workerData.maxBytes) return null;
		}
		if (pin) {
			// BEGIN is deferred: the first read fixes the WAL view.
			db.prepare("SELECT id FROM meta").get();
			// A writer that timed out may already have abandoned this copy.
			if (Atomics.compareExchange(pin, 0, Pin.pending, Pin.pinned) !== Pin.pending) return;
			Atomics.notify(pin, 0);
		}
		bytes = db.serialize();
	} catch (error) {
		if (pin) {
			Atomics.store(pin, 0, Pin.abandoned);
			Atomics.notify(pin, 0);
		}
		throw error;
	} finally {
		db?.close();
	}
	return bytes;
}
// Slot 0 tracks the pin, slot 1 owns the connection.
// Claim it before opening SQLite, even if the next save gave up on the pin.
function snapshot() {
	if (pin && Atomics.compareExchange(pin, 1, Reader.pending, Reader.reading) !== Reader.pending) return;
	try {
		return read();
	} finally {
		if (pin) {
			Atomics.store(pin, 1, Reader.closed);
			Atomics.notify(pin, 1);
		}
	}
}
const bytes = snapshot();
if (bytes === null) parentPort.postMessage(null);
if (bytes) parentPort.postMessage(bytes, [bytes.buffer]);
`;

/** How many workers may have each career's file open. */
const readers = new Map<string, number>();

/**
 * Whether a worker started here, for a copy of any session or an export, may
 * still have the career at `path` open. It counts from before the worker
 * starts until it has ended.
 */
export const isBeingRead = (path: string) => readers.has(path);

const countReader = (path: string, worker: Worker) => {
	readers.set(path, (readers.get(path) ?? 0) + 1);
	worker.once("exit", () => {
		const left = (readers.get(path) ?? 1) - 1;
		if (left) readers.set(path, left);
		else readers.delete(path);
	});
};

/** Reads the career off the core's thread, including for export (#1406). */
export const snapshot = (
	path: string,
	timeout = LOCK_TIMEOUT,
	flag?: Int32Array,
	maxBytes?: number,
) =>
	new Promise<Uint8Array>((resolve, reject) => {
		const worker = new Worker(WORKER, {
			eval: true,
			workerData: { path, timeout, flag, Pin, Reader, maxBytes },
		});
		countReader(path, worker);
		worker.once("message", (bytes: Uint8Array | null) => {
			if (bytes === null) reject(new SnapshotTooLarge());
			else resolve(bytes);
		});
		worker.once("error", reject);
		worker.once("exit", (code) =>
			reject(new Error(`The snapshot worker exited with code ${code}`)),
		);
	});

/** Writes the copy a part at a time, syncing each part before the next. */
export async function writePaced(path: string, bytes: Uint8Array) {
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

/**
 * Start reading immediately, even while an earlier copy writes. The next
 * writer waits for the pin, and the worker releases it once it has the bytes.
 */
export function pinCopy(career: string) {
	const flag = new Int32Array(new SharedArrayBuffer(8));
	let timedOut = false;
	const busy = () =>
		Object.assign(new Error("Timed out pinning the monthly backup"), {
			code: "ERR_SQLITE_ERROR",
			errcode: 5,
		});
	// A cancelled worker may never start, so settle without waiting for exit.
	let cancel: (publish: boolean) => void;
	const result = new Promise<
		{ bytes: Uint8Array } | { error: unknown } | undefined
	>((resolve) => {
		cancel = (publish) =>
			resolve(publish || timedOut ? { error: busy() } : undefined);
		void snapshot(career, PIN_TIMEOUT, flag).then(
			(bytes) => resolve({ bytes }),
			(error: unknown) => resolve({ error: timedOut ? busy() : error }),
		);
	});
	const abandonPin = () => {
		if (
			Atomics.compareExchange(flag, 0, Pin.pending, Pin.abandoned) ===
			Pin.pending
		) {
			timedOut = true;
			Atomics.notify(flag, 0);
		}
	};
	const beforeSave = () => {
		if (
			Atomics.load(flag, 0) === Pin.pending &&
			Atomics.wait(flag, 0, Pin.pending, PIN_TIMEOUT) === "timed-out"
		)
			abandonPin();
	};
	// Close is synchronous. Only the worker can release a live connection,
	// so wait for its finally, never for a message on this thread's event loop.
	const close = (publish: boolean) => {
		// Restore relies on an already started copy. Bound startup in case
		// the worker failed before entering the script and cannot notify.
		const startupTimedOut =
			publish &&
			Atomics.load(flag, 1) === Reader.pending &&
			Atomics.wait(flag, 1, Reader.pending, LOCK_TIMEOUT) === "timed-out";
		const state = Atomics.compareExchange(
			flag,
			1,
			Reader.pending,
			Reader.closed,
		);
		if (state === Reader.pending) {
			Atomics.store(flag, 0, Pin.abandoned);
			Atomics.notify(flag, 0);
			cancel(publish);
		} else if (state === Reader.reading) {
			// A pinned reader can finish from the WAL after close. A late pin
			// must never see changes made by the next session.
			if (
				startupTimedOut ||
				Atomics.wait(flag, 1, Reader.reading, LOCK_TIMEOUT) === "timed-out"
			)
				abandonPin();
		}
	};
	return { beforeSave, result, close };
}
