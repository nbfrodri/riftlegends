import type { SaveFailure } from "@rift-legends/contracts";

// SQLite's primary result codes (the low byte of an extended one).
const SQLITE_ERROR = 1;
const SQLITE_BUSY = 5;
const SQLITE_PERM = 3;
const SQLITE_READONLY = 8;
const SQLITE_IOERR = 10;
const SQLITE_CORRUPT = 11;
const SQLITE_FULL = 13;
const SQLITE_CANTOPEN = 14;
const SQLITE_NOTADB = 26;

const sqlite = new Map<unknown, SaveFailure>([
	[SQLITE_FULL, "disk-full"],
	[SQLITE_PERM, "read-only"],
	[SQLITE_READONLY, "read-only"],
	[SQLITE_CANTOPEN, "read-only"],
	[SQLITE_IOERR, "disk-error"],
	[SQLITE_CORRUPT, "disk-error"],
	[SQLITE_NOTADB, "disk-error"],
]);

// Node's file system errors, as when the careers folder is made.
const system = new Map<unknown, SaveFailure>([
	["ENOSPC", "disk-full"],
	["EDQUOT", "disk-full"],
	["EACCES", "read-only"],
	["EPERM", "read-only"],
	["EROFS", "read-only"],
	["EIO", "disk-error"],
	// Windows: another program holds the file, as when deleting it (#1160).
	["EBUSY", "read-only"],
]);

/** The low byte of a SQLite error's code, or `undefined` for other errors. */
const sqliteCode = (error: unknown) => {
	if (!(error instanceof Error) || !("errcode" in error)) return undefined;
	return typeof error.errcode === "number" ? error.errcode & 0xff : undefined;
};

/** Whether `error` is SQLite's: another connection holds the file (#1406). */
export const isLocked = (error: unknown) => sqliteCode(error) === SQLITE_BUSY;

/**
 * Whether SQLite's own JSON functions, as those of a migration, found text
 * that is not JSON. SQLite gives it no code of its own, only its message.
 */
export const isMalformedJson = (error: unknown) =>
	sqliteCode(error) === SQLITE_ERROR &&
	error instanceof Error &&
	error.message.includes("malformed JSON");

/**
 * Why a career could not be read, or `undefined` if what it holds is to
 * blame. A lock is as a file another program holds (#1160).
 */
export const readFailure = (error: unknown): SaveFailure | undefined => {
	const code = sqliteCode(error);
	if (code === SQLITE_CORRUPT || code === SQLITE_NOTADB) return undefined;
	return isLocked(error) ? "read-only" : saveFailure(error);
};

/** A lock or a disk failure says nothing about the contents of a career. */
export const rethrowReadFailure = (error: unknown) => {
	if (readFailure(error)) throw error;
};

/**
 * The reason of an error thrown while writing a career, or `undefined` when
 * the disk is not to blame: a broken rule or a bug still throws.
 */
export function saveFailure(error: unknown): SaveFailure | undefined {
	if (!(error instanceof Error) || !("code" in error)) return undefined;
	if (error.code !== "ERR_SQLITE_ERROR") return system.get(error.code);
	return sqlite.get(sqliteCode(error));
}
