import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import {
	type CareerEntry,
	type CareerLabel,
	type CareerStatus,
	careerId,
} from "@rift-legends/contracts";
import { SIM_VERSION } from "@rift-legends/core";
import { monthlyCopies, safetyCopy } from "./backups";
import { SCHEMA_VERSION } from "./schema";
import {
	type CareerMeta,
	type CareerStore,
	type CommandRecord,
	createCareer,
	openCareer,
} from "./store";

// The career library (plan 28, #804): the careers of one folder, each in
// `<id>.sqlite`. It lists them reading only their meta, creates a career
// without leaving half a file, checks a career before opening it and deletes
// a career with its journals and its backups (#808 writes them, in
// `backups/<id>/`). An id is only ever a file name.

type CareerFileCode =
	| "unknown-career"
	| "career-damaged"
	| "career-too-new"
	| "career-busy";

/** Why the library refuses a career; its code is the core error the host answers. */
export class CareerFileError extends Error {
	constructor(
		readonly code: CareerFileCode,
		readonly id: string,
	) {
		super(`${code}: ${id}`);
		this.name = "CareerFileError";
	}
}

/** A new career: the library stamps when it was opened. */
interface NewCareer {
	readonly meta: CareerMeta;
	readonly label: Omit<CareerLabel, "lastOpened">;
	readonly content: string;
	readonly record: CommandRecord;
}

/** An open career of the library, which copies it at each new month (B1). */
export interface CareerFile extends CareerStore {
	/** Settles when the copies started so far are written or have failed. */
	backedUp(): Promise<void>;
}

export interface CareerLibrary {
	/** Every career of the folder, the last opened first, damaged ones last. */
	list(): CareerEntry[];
	/** Creates `<id>.sqlite` with its first command, or leaves no file. */
	create(id: string, career: NewCareer): CareerFile;
	/**
	 * Opens a career that passes `quick_check` and stamps `last_opened`. A
	 * career this build migrates or upgrades is first copied (B2). `accept`
	 * reads it first: if it throws, the career closes with nothing written, as
	 * the host does with a career of newer rules (plan 13, P7).
	 */
	open(id: string, accept?: (store: CareerStore) => void): CareerFile;
	/** Deletes a closed career: its file, its journals and its backups. */
	remove(id: string): void;
}

const EXTENSION = ".sqlite";
/** The files SQLite keeps next to a career while it writes. */
const JOURNALS = ["-wal", "-shm", "-journal"] as const;

const isId = (id: string) => careerId.safeParse(id).success;

type Row = Record<string, unknown>;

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
 * The meta row as this build writes it, or nothing if it is not one. An older
 * schema may lack the columns a migration adds: they read as empty.
 */
const readMeta = (db: DatabaseSync) => {
	if (!onlyTables(db)) return undefined;
	const row = db.prepare("SELECT * FROM meta WHERE id = 1").get() as
		| Row
		| undefined;
	if (!row || !Number.isInteger(row.schema_version) || !isText(row.game_date))
		return undefined;
	const version = row.schema_version as number;
	const status: Exclude<CareerStatus, "damaged"> =
		version === SCHEMA_VERSION
			? "ok"
			: version < SCHEMA_VERSION
				? "upgrade"
				: "too-new";
	const field = (column: string, empty: unknown) =>
		status === "upgrade" && !(column in row) ? empty : row[column];
	const ironman = field("ironman", 0);
	const text = {
		name: field("name", ""),
		team: field("team", ""),
		contentLabel: field("content_label", ""),
		lastOpened: field("last_opened", ""),
	};
	if (!(ironman === 0 || ironman === 1) || !Object.values(text).every(isText))
		return undefined;
	return {
		status,
		...(text as Record<keyof typeof text, string>),
		ironman: ironman === 1,
		gameDate: row.game_date,
	};
};

/**
 * Reads a career with a connection that writes nothing. It is not read-only:
 * SQLite must be able to roll back a journal left by a crash, or a career
 * that only needs that would look damaged.
 */
const inspect = <T>(path: string, read: (db: DatabaseSync) => T) => {
	let db: DatabaseSync | undefined;
	try {
		db = new DatabaseSync(path);
		db.exec("PRAGMA query_only = ON");
		return read(db);
	} catch {
		return undefined;
	} finally {
		// In WAL the last connection to close removes `-wal` and `-shm`, which
		// `query_only` would forbid: reading leaves the folder as it found it.
		try {
			db?.exec("PRAGMA query_only = OFF");
		} catch {}
		db?.close();
	}
};

/** Writes columns of `meta` that only the career manager reads. */
const setMeta = (path: string, columns: string, ...values: SQLInputValue[]) => {
	const db = new DatabaseSync(path);
	try {
		db.exec("PRAGMA synchronous = FULL");
		db.prepare(`UPDATE meta SET ${columns}`).run(...values);
	} finally {
		db.close();
	}
};

const sizeOf = (path: string) => (existsSync(path) ? statSync(path).size : 0);

/** Last opened first; then by id, so the order never depends on the disk. */
const byLastOpened = (a: CareerEntry, b: CareerEntry) => {
	const opened = (entry: CareerEntry) =>
		entry.status === "damaged" ? "" : entry.lastOpened;
	return (
		opened(b).localeCompare(opened(a)) ||
		(a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
	);
};

/**
 * The library of the careers in `folder` (`userData/careers`). `now` is the
 * host's clock, for `last_opened`; the core never sees it. A monthly copy
 * that fails goes to `onCopyError` and the career goes on.
 */
export function careerLibrary(
	folder: string,
	now: () => Date = () => new Date(),
	onCopyError: (error: unknown) => void = (error) =>
		console.error("Could not back up the career", error),
): CareerLibrary {
	/** Careers this library has open: they can be neither reopened nor deleted. */
	const opened = new Set<string>();

	/** The file of `id`; an id that cannot name a file names no career. */
	const fileOf = (id: string) => {
		if (!isId(id)) throw new CareerFileError("unknown-career", id);
		return join(folder, `${id}${EXTENSION}`);
	};
	/** The copies of a valid id. */
	const backupsOf = (id: string) => join(folder, "backups", id);

	const removeFiles = (path: string) => {
		for (const journal of JOURNALS)
			rmSync(`${path}${journal}`, { force: true });
		rmSync(path, { force: true });
	};

	/** A career just opened, whose file is at the game date `gameDate`. */
	const tracked = (
		id: string,
		store: CareerStore,
		gameDate: string,
	): CareerFile => {
		opened.add(id);
		const months = monthlyCopies(backupsOf(id), store, gameDate, onCopyError);
		return {
			...store,
			save: (record) => {
				store.save(record);
				months.saved(record.gameDate);
			},
			backedUp: months.settled,
			close: () => {
				opened.delete(id);
				months.close();
				store.close();
			},
		};
	};

	const entryOf = (id: string): CareerEntry => {
		const path = fileOf(id);
		const size = statSync(path).size + sizeOf(`${path}-wal`);
		const meta = inspect(path, readMeta);
		return meta ? { id, size, ...meta } : { id, status: "damaged", size };
	};

	return {
		list: () => {
			if (!existsSync(folder)) return [];
			return readdirSync(folder, { withFileTypes: true })
				.filter((entry) => entry.isFile() && entry.name.endsWith(EXTENSION))
				.map((entry) => entry.name.slice(0, -EXTENSION.length))
				.filter(isId)
				.map(entryOf)
				.sort(byLastOpened);
		},

		create: (id, { label, ...career }) => {
			const path = fileOf(id);
			// A journal left with no career would be read into the new one.
			if ([path, ...JOURNALS.map((j) => `${path}${j}`)].some(existsSync))
				throw new Error(`A career already exists at ${path}`);
			mkdirSync(folder, { recursive: true });
			let store: CareerStore | undefined;
			try {
				store = createCareer(path, career);
				setMeta(
					path,
					"name = ?, ironman = ?, team = ?, content_label = ?, last_opened = ?",
					label.name,
					label.ironman ? 1 : 0,
					label.team,
					label.contentLabel,
					now().toISOString(),
				);
				return tracked(id, store, career.record.gameDate);
			} catch (error) {
				store?.close();
				removeFiles(path);
				throw error;
			}
		},

		open: (id, accept) => {
			const path = fileOf(id);
			if (opened.has(id)) throw new CareerFileError("career-busy", id);
			if (!existsSync(path)) throw new CareerFileError("unknown-career", id);
			const meta = inspect(path, (db) => {
				const check = db.prepare("PRAGMA quick_check").all();
				const ok = check.length === 1 && check[0]?.quick_check === "ok";
				const read = ok ? readMeta(db) : undefined;
				if (!read) return undefined;
				const { sim_version } = db
					.prepare("SELECT sim_version FROM meta")
					.get() as Row;
				return { ...read, simVersion: Number(sim_version) };
			});
			if (!meta) throw new CareerFileError("career-damaged", id);
			if (meta.status === "too-new")
				throw new CareerFileError("career-too-new", id);
			// The schema migration below and the simulation upgrade of
			// `career.load` (#730) replace the career: a copy goes first (B2).
			if (meta.status === "upgrade" || meta.simVersion < SIM_VERSION)
				safetyCopy(path, backupsOf(id));
			const store = openCareer(path);
			try {
				accept?.(store);
				setMeta(path, "last_opened = ?", now().toISOString());
			} catch (error) {
				store.close();
				throw error;
			}
			return tracked(id, store, meta.gameDate);
		},

		remove: (id) => {
			const path = fileOf(id);
			if (opened.has(id)) throw new CareerFileError("career-busy", id);
			if (!existsSync(path)) throw new CareerFileError("unknown-career", id);
			// The career file goes after its journals: if a delete fails, the
			// career is still listed and can be deleted again.
			removeFiles(path);
			// `rmSync` deletes a link without following it.
			rmSync(backupsOf(id), { recursive: true, force: true });
		},
	};
}
