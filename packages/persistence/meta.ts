import {
	DatabaseSync,
	type SQLInputValue,
	type SQLOutputValue,
} from "node:sqlite";
import type { CareerStatus } from "@rift-legends/contracts";
import { SIM_VERSION } from "@rift-legends/core";
import { SCHEMA_VERSION } from "./schema";

// Reading and writing the `meta` of a career file without trusting it: the
// career library lists and opens careers with these, and an imported file is
// read the same way (plan 28, X5).

/** The `meta` row of a career, as SQLite gives it. */
export type MetaRow = Readonly<Record<string, unknown>>;

const isText = (value: unknown): value is string => typeof value === "string";

/**
 * Whether `meta` is a table and the file brings no trigger or view: SQL that
 * comes in a file never runs, neither when reading `meta` nor when a write
 * would fire it (plan 28, X5).
 */
const onlyTables = (db: DatabaseSync) => {
	const objects = db
		.prepare(
			"SELECT type FROM sqlite_schema WHERE type IN ('trigger', 'view') OR name = 'meta'",
		)
		.all();
	return objects.length === 1 && objects[0]?.type === "table";
};

/**
 * Whether a newer app wrote this `meta`, by its schema or its rules: opening
 * refuses it, so importing or restoring it does too (#1835).
 */
export const isNewer = (row: Record<string, SQLOutputValue>) =>
	Number(row.schema_version) > SCHEMA_VERSION ||
	Number(row.sim_version) > SIM_VERSION;

const META = "SELECT * FROM meta WHERE id = 1";

/** The meta row of a career file, to label its compressed copy (#1452). */
export const metaRowOf = (db: DatabaseSync): MetaRow | undefined =>
	db.prepare(META).get();

/**
 * What `row` says of its career, or nothing if this build does not write such
 * a row. An older schema may lack the columns a migration adds: they read as
 * empty.
 */
export const metaOf = (row: MetaRow | undefined) => {
	const version = row?.schema_version;
	if (
		!row ||
		typeof version !== "number" ||
		!Number.isInteger(version) ||
		!isText(row.game_date)
	)
		return undefined;
	const status: Exclude<CareerStatus, "damaged" | "unreadable"> =
		version === SCHEMA_VERSION
			? "ok"
			: version < SCHEMA_VERSION
				? "upgrade"
				: "too-new";
	const field = (column: string, empty: unknown) =>
		status === "upgrade" && !(column in row) ? empty : row[column];
	const ironman = field("ironman", 0);
	const name = field("name", "");
	const team = field("team", "");
	const contentLabel = field("content_label", "");
	const lastOpened = field("last_opened", "");
	if (
		!(ironman === 0 || ironman === 1) ||
		!isText(name) ||
		!isText(team) ||
		!isText(contentLabel) ||
		!isText(lastOpened)
	)
		return undefined;
	return {
		status,
		name,
		team,
		contentLabel,
		lastOpened,
		ironman: ironman === 1,
		gameDate: row.game_date,
	};
};

/** The meta of a career file, read without trusting it. */
export const readMeta = (db: DatabaseSync) =>
	onlyTables(db) ? metaOf(metaRowOf(db)) : undefined;

/**
 * Reads a career with a connection that writes nothing, and throws what
 * SQLite throws. It is not read-only: SQLite must be able to roll back a
 * journal left by a crash, or a career that only needs that would look
 * damaged.
 */
export const readCareer = <T>(path: string, read: (db: DatabaseSync) => T) => {
	let db: DatabaseSync | undefined;
	try {
		db = new DatabaseSync(path);
		db.exec("PRAGMA query_only = ON");
		return read(db);
	} finally {
		// In WAL the last connection to close removes `-wal` and `-shm`, which
		// `query_only` would forbid: reading leaves the folder as it found it.
		try {
			db?.exec("PRAGMA query_only = OFF");
		} catch {}
		db?.close();
	}
};

/** As `readCareer`, with `undefined` for a career it cannot read. */
export const inspect = <T>(path: string, read: (db: DatabaseSync) => T) => {
	try {
		return readCareer(path, read);
	} catch {
		return undefined;
	}
};

/** Writes columns of `meta` that only the career manager reads. */
export const setMeta = (
	path: string,
	columns: string,
	...values: SQLInputValue[]
) => {
	const db = new DatabaseSync(path);
	try {
		db.exec("PRAGMA synchronous = FULL");
		db.prepare(`UPDATE meta SET ${columns}`).run(...values);
	} finally {
		db.close();
	}
};
