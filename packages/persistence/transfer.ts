import {
	closeSync,
	createReadStream,
	createWriteStream,
	fsyncSync,
	openSync,
	readSync,
	rmSync,
	statSync,
	writeSync,
} from "node:fs";
import { writeFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pipeline, Readable } from "node:stream";
import { pipeline as pipelineAsync } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import { careerName, contentSet } from "@rift-legends/contracts";
import { z } from "zod";
import { writeAtomic } from "./atomic";
import { passes } from "./backups";
import { rethrowReadFailure, saveFailure } from "./failure";
import { exportScratch } from "./leftovers";
import { inspect, isNewer } from "./meta";
import { dropProjections, isProjection } from "./projections";
import { MIGRATIONS, SCHEMA_V1, SCHEMA_VERSION } from "./schema";
import { LOCK_TIMEOUT, SnapshotTooLarge, snapshot } from "./snapshot";

// Exporting and importing a career file (plan 28, #810, #981). The export is a
// consistent copy of the career, a worker's snapshot that waits for a lock on
// it (#1406), without the projections (a cache that opening the career
// rebuilds) and gzipped. An imported file is the user's and nothing trusts
// it: it is copied first, and the copy is read only as data, with its schema
// compared to the ones this build writes (X5).

/** Larger files are not careers: a year of real content takes about 64 MB. */
export const MAX_IMPORT_BYTES = 1024 ** 3;

/** What an import reads, and unpacks, at a time. */
export const IMPORT_CHUNK = 256 * 1024;

const HEADER = "SQLite format 3\0";

/** The two bytes a gzip file starts with: the export since #981. */
const GZIP_MAGIC = [0x1f, 0x8b];

/**
 * Writes a consistent copy of the career at `path` to `to`, which main's save
 * dialog chose: its SQLite without the projections tables, gzipped, as one
 * file that needs no journal beside it (#981). It is written atomically
 * (#973), so a failed export never leaves half a file nor removes the one the
 * user chose to write over, nor any other file of that folder. The plain copy
 * it gzips goes in `scratch`, the careers folder: if the process dies, the
 * next start sweeps it (#1366).
 */
export async function exportCareer(
	path: string,
	to: string,
	scratch: string,
	lockTimeout = LOCK_TIMEOUT,
	limit = MAX_IMPORT_BYTES,
) {
	const maxBytes = Math.min(limit, MAX_IMPORT_BYTES);
	await writeAtomic(to, async (part) => {
		const plain = exportScratch(scratch);
		try {
			try {
				await writeFile(
					plain,
					await snapshot(path, lockTimeout, undefined, maxBytes),
				);
			} finally {
				// The worker's read-only connection cannot remove the career's
				// `-wal` and `-shm`; one that reads it and closes last does.
				inspect(path, (db) => db.prepare("PRAGMA schema_version").get());
			}
			const copy = new DatabaseSync(plain);
			try {
				// A throwaway copy: nothing to sync until it is gzipped.
				copy.exec("PRAGMA synchronous = OFF");
				copy.exec("PRAGMA journal_mode = DELETE");
				// Freed pages are zeroed, which gzip folds: no need for a VACUUM.
				copy.exec("PRAGMA secure_delete = ON");
				dropProjections(copy);
			} finally {
				copy.close();
			}
			// Import bounds both the unpacked SQLite and the gzip file.
			if (statSync(plain).size > maxBytes) throw new SnapshotTooLarge();
			await pipelineAsync(
				createReadStream(plain),
				createGzip(),
				createWriteStream(part),
			);
			if (statSync(part).size > maxBytes) throw new SnapshotTooLarge();
		} finally {
			for (const suffix of ["", "-wal", "-shm", "-journal"])
				rmSync(`${plain}${suffix}`, { force: true });
		}
	});
}

function writeChunk(fd: number, chunk: Buffer) {
	for (let offset = 0; offset < chunk.length; ) {
		const written = writeSync(fd, chunk, offset, chunk.length - offset);
		if (written === 0)
			throw Object.assign(new Error("Import write made no progress"), {
				code: "EIO",
			});
		offset += written;
	}
}

/** A file that is not one to import: not regular, unreadable or too large. */
class NotImportable extends Error {}

/** What a bad gzip file makes `node:zlib` throw. */
const isBadGzip = (error: unknown) =>
	error instanceof Error &&
	"code" in error &&
	String(error.code).startsWith("Z_");

/** Runs `read` on the user's file: only an error of the disk is thrown as it is. */
const reading = <T>(read: () => T): T => {
	try {
		return read();
	} catch (error) {
		rethrowReadFailure(error);
		throw new NotImportable();
	}
};

/**
 * Opens the user's file, a regular one of at most `max` bytes: a device or a
 * pipe is never read, since it might never end.
 */
const openImport = (from: string, max: number) => {
	try {
		const stat = statSync(from);
		if (isAbsolute(from) && stat.isFile() && stat.size <= max)
			return openSync(from, "r");
	} catch (error) {
		if (saveFailure(error) === "disk-error") throw error;
	}
	throw new NotImportable();
};

const isGzip = (source: number) => {
	const magic = Buffer.alloc(GZIP_MAGIC.length);
	reading(() => readSync(source, magic, 0, magic.length, 0));
	return GZIP_MAGIC.every((byte, i) => magic[i] === byte);
};

/** The bytes of `source`, a chunk at a time, up to `max`. */
function* chunksOf(source: number, max: number) {
	for (let total = 0; ; ) {
		// A new one each time: the last may still be waiting to be unpacked.
		const chunk = Buffer.allocUnsafe(IMPORT_CHUNK);
		const read = reading(() => readSync(source, chunk, 0, chunk.length, null));
		if (read === 0) return;
		total += read;
		// The file may grow after it was measured.
		if (total > max) throw new NotImportable();
		yield chunk.subarray(0, read);
	}
}

/** `chunks` unpacked as they are read; whoever reads it gets their errors. */
const unpacked = (chunks: Iterable<Buffer>): AsyncIterable<Buffer> =>
	pipeline(
		Readable.from(chunks),
		createGunzip({ chunkSize: IMPORT_CHUNK }),
		() => {},
	);

/**
 * Writes the user's file `from` to `to`, a new file of the careers folder,
 * unpacked if it is a gzip file (the export since #981); a SQLite file of the
 * previous format stays as it is. It holds a few chunks at a time, whatever
 * the size of the career (#1837). False when `from` is not a regular file
 * this process can read, is bad gzip or passes `max` bytes, packed or not.
 * Errors of the disk are thrown, as when it is full. What is written is read,
 * as the file of the user is, only as data by `checkImport`.
 */
export async function stageImport(
	from: string,
	to: string,
	max: number,
): Promise<boolean> {
	let source: number | undefined;
	let target: number | undefined;
	let chunks: ReturnType<typeof chunksOf> | undefined;
	try {
		source = openImport(from, max);
		target = openSync(to, "wx");
		chunks = chunksOf(source, max);
		let total = 0;
		// Every write is in this loop, so none is left once a file is closed.
		for await (const chunk of isGzip(source) ? unpacked(chunks) : chunks) {
			total += chunk.length;
			if (total > max) return false;
			writeChunk(target, chunk);
		}
		fsyncSync(target);
		return true;
	} catch (error) {
		if (error instanceof NotImportable || isBadGzip(error)) return false;
		throw error;
	} finally {
		// The streams may ask for one chunk more: the file is about to close, and
		// its number may then be another's.
		chunks?.return();
		if (target !== undefined) closeSync(target);
		if (source !== undefined) closeSync(source);
	}
}

/** The meta row of a career this build reads; v1 has no label columns. */
const metaRow = z.strictObject({
	id: z.literal(1),
	schema_version: z.int().min(1),
	game_version: z.string().max(64),
	content_version: z.int(),
	sim_version: z.int(),
	game_date: z.iso.date(),
	// Empty in a career migrated from v1.
	name: z.union([z.literal(""), careerName]).optional(),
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
		for (const { sql } of MIGRATIONS.slice(0, version - 1))
			if (sql) db.exec(sql);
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

/** The one meta row of a file with no trigger or view, if it has it. */
const rowOf = (db: DatabaseSync) => {
	const objects = db.prepare("SELECT type, name FROM sqlite_schema").all();
	if (
		objects.some(({ type }) => type === "trigger" || type === "view") ||
		!objects.some(({ type, name }) => type === "table" && name === "meta")
	)
		return undefined;
	const rows = db.prepare("SELECT * FROM meta").all();
	return rows.length === 1 && Number.isInteger(rows[0]?.schema_version)
		? rows[0]
		: undefined;
};

/**
 * The meta of a career of a schema this build knows, if its tables are that
 * schema's
 * and every fact has its type and is at its position.
 */
const contentsOf = (db: DatabaseSync, row: Record<string, unknown>) => {
	const meta = metaRow.safeParse(row).data;
	if (!meta || objectsOf(db) !== schemaOf(meta.schema_version))
		return undefined;
	// Opening a career reads only some of its facts. SQLite's functions take
	// JSON the parser does not, as JSON5: only `json_valid` is as strict.
	const mismatch = db
		.prepare(
			`SELECT 1 FROM facts WHERE NOT json_valid(fact)
			OR json_type(fact, '$.position') IS NOT 'integer'
			OR json_type(fact, '$.type') IS NOT 'text'
			OR json_extract(fact, '$.position') != position LIMIT 1`,
		)
		.get();
	return mismatch ? undefined : meta;
};

/**
 * Whether restoring a copy of the career in `db`, which passes `quick_check`,
 * would take it (#1948). Of a newer schema this build knows nothing more.
 */
export const isRestorable = (db: DatabaseSync) => {
	try {
		const row = rowOf(db);
		if (!row) return false;
		return (
			Number(row.schema_version) > SCHEMA_VERSION ||
			contentsOf(db, row) !== undefined
		);
	} catch (error) {
		rethrowReadFailure(error);
		return false;
	}
};

type Checked =
	| { readonly status: "ok"; readonly name: string; readonly upgrade: boolean }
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
		const row = passes(db) ? rowOf(db) : undefined;
		if (!row) return invalid;
		if (isNewer(row)) return { status: "career-too-new" };
		const meta = contentsOf(db, row);
		if (!meta) return invalid;
		return {
			status: "ok",
			name: meta.name ?? "",
			upgrade: meta.schema_version < SCHEMA_VERSION,
		};
	} catch (error) {
		rethrowReadFailure(error);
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
	// As the player sees them: an emoji of several code points is one.
	const characters = new Intl.Segmenter().segment(name);
	for (let n = 2; ; n++) {
		const suffix = ` (${n})`;
		const prefix = name.slice(
			0,
			characters.containing(MAX_NAME - suffix.length)?.index,
		);
		const numbered = `${prefix.trimEnd()}${suffix}`;
		if (!taken.has(numbered)) return numbered;
	}
}
