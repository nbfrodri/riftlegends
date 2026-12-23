import { closeSync, openSync, readSync } from "node:fs";

const CHUNK = 256 * 1024;

/**
 * Reads the file from start to end so the system has it in memory, and returns
 * its bytes. `quick_check` reads every page of a career, one by one and in the
 * order of its tables: from the disk that is several times slower (#1966).
 * What fails here says nothing: SQLite reads the file next and tells why.
 *
 * Closing a file drops the locks this process holds on it, those of SQLite
 * too: call it only on a career no connection of this process has open, those of
 * the snapshot workers included (`isBeingRead`).
 */
export function readAhead(path: string) {
	let total = 0;
	try {
		const file = openSync(path, "r");
		try {
			const chunk = Buffer.allocUnsafe(CHUNK);
			for (;;) {
				const read = readSync(file, chunk, 0, CHUNK, null);
				if (read === 0) break;
				total += read;
			}
		} finally {
			closeSync(file);
		}
	} catch {}
	return total;
}
