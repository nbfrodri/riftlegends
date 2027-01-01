import { type Stats, statSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import type { CoreError } from "@rift-legends/contracts";
import { isLocked, readFailure, rethrowReadFailure } from "./failure";
import { readCareer, readMeta } from "./meta";
import { isSameFile } from "./packed";
import { CareerUnreadable } from "./store";

type CareerFileCode =
	| "unknown-career"
	| "career-damaged"
	| "career-unreadable"
	| "career-too-new"
	| "career-busy"
	| "career-invalid"
	| "export-failed"
	| "ironman"
	| "unknown-backup";

/** Why the library refuses a career; its code is the core error the host answers. */
export class CareerFileError extends Error {
	constructor(
		readonly code: CareerFileCode,
		readonly id: string,
		readonly params: CoreError["params"] = {},
	) {
		super(`${code}: ${id}`);
		this.name = "CareerFileError";
	}
}

/**
 * Refuses to export the career `id` if it is damaged or the disk fails to
 * read it. A lock another connection holds is neither: the export waits for
 * it (#1406). So a career both locked and damaged passes; importing the
 * exported file validates it.
 */
export const assertExportable = (id: string, path: string) => {
	let meta: ReturnType<typeof readMeta>;
	try {
		meta = readCareer(path, readMeta);
	} catch (error) {
		if (isLocked(error)) return;
		const reason = readFailure(error);
		if (reason) throw new CareerFileError("career-unreadable", id, { reason });
	}
	if (!meta) throw new CareerFileError("career-damaged", id);
};

/** Runs `run`, which reads career `id`; a disk that fails it says why. */
export const readingCareer = <T>(id: string, run: () => T) => {
	try {
		return run();
	} catch (error) {
		const reason = readFailure(error);
		if (reason) throw new CareerFileError("career-unreadable", id, { reason });
		throw error;
	}
};

/** Whether `error` says the career holds rows this build does not write. */
export const isDamage = (error: unknown) =>
	error instanceof CareerUnreadable ||
	(error instanceof CareerFileError && error.code === "career-invalid");

/**
 * The careers this library found damaged, each with the file it found (#1549):
 * a hint for `list`, which reads only the meta. A mark holds while the file
 * is the same one; it never authorizes a recovery.
 */
export const damageMarks = () => {
	const marks = new Map<string, Stats>();
	return {
		mark: (id: string, path: string) => {
			marks.set(id, statSync(path));
		},
		clear: (id: string) => marks.delete(id),
		/** Whether `id` is marked and `file` is still the file it was found in. */
		holds: (id: string, file: Stats) => {
			const mark = marks.get(id);
			return mark !== undefined && isSameFile(mark, file);
		},
	};
};

/** Runs `run`; a lock another connection holds is `career-busy`, never damage. */
export const unlessLocked = <T>(id: string, run: () => T) => {
	try {
		return run();
	} catch (error) {
		if (isLocked(error)) throw new CareerFileError("career-busy", id);
		throw error;
	}
};

/**
 * Runs `read`, or gives nothing if what it reads is damaged. Disk errors and
 * locks throw: they say nothing about it.
 */
export const unlessDamaged = <T>(read: () => T) => {
	try {
		return read();
	} catch (error) {
		rethrowReadFailure(error);
		return undefined;
	}
};

/** Reads the career at `path`, or nothing if what it holds is damaged. */
export const inspectContents = <T>(
	path: string,
	read: (db: DatabaseSync) => T,
) => unlessDamaged(() => readCareer(path, read));

/** As `inspectContents`, with a lock as `career-busy`. */
export const inspectOrBusy = <T>(
	id: string,
	path: string,
	read: (db: DatabaseSync) => T,
) => unlessLocked(id, () => inspectContents(path, read));
