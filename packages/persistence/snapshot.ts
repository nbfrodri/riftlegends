import { open } from "node:fs/promises";
import { Worker } from "node:worker_threads";

// #1200: serialize off the core's thread, then write 1 MB at a time,
// syncing each part before the next so saves do not wait behind the
// whole copy's writes.
const PART = 1024 * 1024;

/** How long an export waits for a lock on the career (ms, #1406). */
export const LOCK_TIMEOUT = 5_000;

// Bound the next write's wait for the worker to start and pin the month.
// Monthly readers use the same lock timeout; missing the pin drops the copy.
const PIN_TIMEOUT = 100;

/** The evaluated worker needs no entry of its own in the app's build. */
const WORKER = `
const { parentPort, workerData } = require("node:worker_threads");
const { DatabaseSync } = require("node:sqlite");
const { path, timeout, flag: pin } = workerData;
function read() {
	if (pin && Atomics.load(pin, 0) !== 0) return;
	let db;
	let bytes;
	try {
		db = new DatabaseSync(path, { readOnly: true, timeout });
		if (pin) {
			db.exec("BEGIN");
			// BEGIN is deferred: the first read fixes the WAL view.
			db.prepare("SELECT id FROM meta").get();
			// A writer that timed out may already have abandoned this copy.
			if (Atomics.compareExchange(pin, 0, 0, 1) !== 0) return;
			Atomics.notify(pin, 0);
		}
		bytes = db.serialize();
	} catch (error) {
		if (pin) {
			Atomics.store(pin, 0, 2);
			Atomics.notify(pin, 0);
		}
		throw error;
	} finally {
		db?.close();
	}
	return bytes;
}
const bytes = read();
if (bytes) parentPort.postMessage(bytes, [bytes.buffer]);
`;

/** Reads the career off the core's thread, including for export (#1406). */
export const snapshot = (
	path: string,
	timeout = LOCK_TIMEOUT,
	flag?: Int32Array,
) =>
	new Promise<Uint8Array>((resolve, reject) => {
		const worker = new Worker(WORKER, {
			eval: true,
			workerData: { path, timeout, flag },
		});
		worker.once("message", resolve);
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
	const flag = new Int32Array(new SharedArrayBuffer(4));
	let timedOut = false;
	const busy = () =>
		Object.assign(new Error("Timed out pinning the monthly backup"), {
			code: "ERR_SQLITE_ERROR",
			errcode: 5,
		});
	const result = snapshot(career, PIN_TIMEOUT, flag).then(
		(bytes) => ({ bytes }),
		(error: unknown) => ({ error: timedOut ? busy() : error }),
	);
	const beforeSave = () => {
		if (
			Atomics.load(flag, 0) === 0 &&
			Atomics.wait(flag, 0, 0, PIN_TIMEOUT) === "timed-out" &&
			Atomics.compareExchange(flag, 0, 0, 2) === 0
		)
			timedOut = true;
	};
	return { beforeSave, result };
}
