import {
	closeSync,
	fsyncSync,
	openSync,
	readSync,
	renameSync,
	rmSync,
	statSync,
	writeSync,
} from "node:fs";
import { isAbsolute } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { contentSet } from "@rift-legends/contracts";
import { z } from "zod";
import type { Row } from "./meta";
import { dropProjections, isProjection } from "./projections";
import { MIGRATIONS, SCHEMA_V1, SCHEMA_VERSION } from "./schema";

// Exporting and importing a career file (plan 28, #810). The export is a
// consistent copy made with SQLite's backup. An imported file is the user's
// and nothing trusts it: it is copied first, and the copy is read only as
// data, with its schema compared to the ones this build writes (X5).

/** Larger files are not careers: a year of real content takes about 64 MB. */
export const MAX_IMPORT_BYTES = 1024 ** 3;

const HEADER = "SQLite format 3\0";

/** The files SQLite may keep next to a database while it writes. */
const removeWithJournals = (path: string) => {
	for (const suffix of ["-wal", "-shm", "-journal", ""])
		rmSync(`${path}${suffix}`, { force: true });
};

const syncFile = (path: string) => {
	const fd = openSync(path, "r+");
	try {
		fsyncSync(fd);
	} finally {
		closeSync(fd);
	}
};

/**
 * Writes a consistent copy of the career at `path` to `to`, which main's save
 * dialog chose, as one file that needs no journal beside it. It is written as
 * `<to>.part` and renamed once whole, so a failed export never leaves half a
 * file nor removes the one the user chose to write over.
 */
export async function exportCareer(path: string, to: string) {
	const part = `${to}.part`;
	removeWithJournals(part);
	try {
		const db = new DatabaseSync(path);
		try {
			db.exec("PRAGMA query_only = ON");
			await backup(db, part);
		} finally {
			// As in `inspect`: the last connection removes the career's `-wal`.
			db.exec("PRAGMA query_only = OFF");
			db.close();
		}
		const copy = new DatabaseSync(part);
		try {
			copy.exec("PRAGMA journal_mode = DELETE");
		} finally {
			copy.close();
		}
		syncFile(part);
		renameSync(part, to);
	} catch (error) {
		removeWithJournals(part);
		throw error;
	}
}

/**
 * Copies the user's file `from` to `to`, a new file of the careers folder,
 * reading at most `max` bytes. False when `from` is not a regular file this
 * process can read within the limit: a device or a pipe is never read, since
 * it might never end. Errors writing `to` are thrown, as a full disk.
 */
export function copyImport(from: string, to: string, max: number): boolean {
	let source: number;
	try {
		const stat = statSync(from);
		if (!isAbsolute(from) || !stat.isFile() || stat.size > max) return false;
		source = openSync(from, "r");
	} catch {
		return false;
	}
	try {
		const target = openSync(to, "wx");
		try {
			const chunk = Buffer.alloc(1024 * 1024);
			let total = 0;
			for (;;) {
				let read: number;
				try {
					read = readSync(source, chunk, 0, chunk.length, null);
				} catch {
					return false;
				}
				if (read === 0) break;
				total += read;
				// The file may grow after it was measured.
				if (total > max) return false;
				writeSync(target, chunk, 0, read);
			}
			fsyncSync(target);
		} finally {
			closeSync(target);
		}
	} finally {
		closeSync(source);
	}
	return true;
}

/** The meta row of a career this build reads; v1 has no label columns. */
const metaRow = z.strictObject({
	id: z.literal(1),
	schema_version: z.int().min(1),
	game_version: z.string().max(64),
	content_version: z.int(),
	sim_version: z.int(),
	game_date: z.iso.date(),
	name: z
		.string()
		.max(60)
		.regex(/^\P{Cc}*$/u)
		.optional(),
	ironman: z.union([z.literal(0), z.literal(1)]).optional(),
	team: z.string().max(64).optional(),
	content_label: z.union([contentSet, z.literal("")]).optional(),
	last_opened: z.string().max(64).optional(),
});

/**
 * What `sqlite_schema` lists, with the SQL's whitespace made single spaces.
 * The projections are left out: they are a cache of the facts (#731), and an
 * imported file's are dropped and rebuilt (`forgetProjections`).
 */
const objectsOf = (db: DatabaseSync) =>
	JSON.stringify(
		db
			.prepare(
				"SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY type, name",
			)
			.all()
			.filter((row) => !isProjection(String(row.tbl_name)))
			.map((row) => ({
				...row,
				sql: typeof row.sql === "string" ? row.sql.replace(/\s+/g, " ") : null,
			})),
	);

/** The objects of a career of schema `version`, as this build makes them. */
const schemaOf = (version: number) => {
	const db = new DatabaseSync(":memory:");
	try {
		db.exec(SCHEMA_V1);
		for (const { sql } of MIGRATIONS.slice(0, version - 1)) db.exec(sql);
		return objectsOf(db);
	} finally {
		db.close();
	}
};

const hasHeader = (path: string) => {
	const fd = openSync(path, "r");
	try {
		const bytes = Buffer.alloc(HEADER.length);
		const read = readSync(fd, bytes, 0, bytes.length, 0);
		return read === bytes.length && bytes.toString("latin1") === HEADER;
	} finally {
		closeSync(fd);
	}
};

type Checked =
	| { readonly status: "ok"; readonly name: string }
	| { readonly status: "career-too-new" | "career-invalid" };

/**
 * Reads the copy of an imported file as data only: its SQLite header, a
 * `quick_check`, no trigger or view, the exact tables of a schema this build
 * knows and a `meta` that Zod accepts. Nothing in the file runs: a trigger
 * would only run on a write, and the file is not written before this passes.
 */
export function checkImport(path: string): Checked {
	const invalid = { status: "career-invalid" } as const;
	if (!hasHeader(path)) return invalid;
	let db: DatabaseSync | undefined;
	try {
		db = new DatabaseSync(path, { defensive: true });
		db.exec("PRAGMA trusted_schema = OFF");
		db.exec("PRAGMA cell_size_check = ON");
		db.exec("PRAGMA query_only = ON");
		const check = db.prepare("PRAGMA quick_check").all();
		if (check.length !== 1 || check[0]?.quick_check !== "ok") return invalid;
		const objects = db.prepare("SELECT type, name FROM sqlite_schema").all();
		if (
			objects.some(({ type }) => type === "trigger" || type === "view") ||
			!objects.some(({ type, name }) => type === "table" && name === "meta")
		)
			return invalid;
		const rows = db.prepare("SELECT * FROM meta").all() as Row[];
		const version = rows[0]?.schema_version;
		if (rows.length !== 1 || !Number.isInteger(version)) return invalid;
		if ((version as number) > SCHEMA_VERSION)
			return { status: "career-too-new" };
		const meta = metaRow.safeParse(rows[0]);
		if (!meta.success || objectsOf(db) !== schemaOf(meta.data.schema_version))
			return invalid;
		return { status: "ok", name: meta.data.name ?? "" };
	} catch {
		return invalid;
	} finally {
		try {
			db?.exec("PRAGMA query_only = OFF");
		} catch {}
		db?.close();
	}
}

/**
 * Drops the projections of an imported copy that `checkImport` accepted: they
 * are never trusted, so opening it folds its facts again (#731).
 */
export function forgetProjections(path: string) {
	const db = new DatabaseSync(path, { defensive: true });
	try {
		dropProjections(db);
	} finally {
		db.close();
	}
}

/** The longest name a career has (plan 28, N1). */
const MAX_NAME = 60;

/** `name`, or `name (2)`, `name (3)`… if a career has it already (X3). */
export function uniqueName(name: string, taken: ReadonlySet<string>) {
	if (!name || !taken.has(name)) return name;
	for (let n = 2; ; n++) {
		const suffix = ` (${n})`;
		const numbered = `${name.slice(0, MAX_NAME - suffix.length).trimEnd()}${suffix}`;
		if (!taken.has(numbered)) return numbered;
	}
}
