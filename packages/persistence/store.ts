import { existsSync, rmSync } from "node:fs";
import { backup, DatabaseSync } from "node:sqlite";
import { type CareerLabel, encodeFact } from "@rift-legends/contracts";
import type { Fact, Projections, SeriesRow, Session } from "@rift-legends/core";
import {
	createProjections,
	project,
	readProjections,
	syncProjections,
} from "./projections";
import {
	MIGRATIONS,
	type Migration,
	SCHEMA_V1,
	schemaVersionOf,
} from "./schema";

/** The last applied command, kept to answer a retry after reopening. */
type LastCommand = NonNullable<Session<unknown>["last"]>;

export interface CareerMeta {
	readonly gameVersion: string;
	readonly contentVersion: number;
	readonly simVersion: number;
}

/** What one accepted command leaves on disk. */
export interface CommandRecord {
	/** Position the next fact will take. */
	readonly position: number;
	/** The whole state, already serialized by its module. */
	readonly state: string;
	readonly gameDate: string;
	/** The rules the state follows, when its module keeps them (P8). */
	readonly simVersion?: number | undefined;
	readonly last: LastCommand;
	/** The series records this command played, one row each. */
	readonly series?: readonly SeriesRow[];
}

interface LoadedCareer {
	readonly meta: CareerMeta & {
		readonly schemaVersion: number;
		readonly gameDate: string;
	};
	/** The content copy, as its module wrote it. */
	readonly content: string;
	readonly position: number;
	readonly state: string;
	readonly series: readonly SeriesRow[];
	readonly last: LastCommand;
}

export interface CareerStore {
	load(): LoadedCareer;
	/** Writes one command in one transaction; it is on disk when this returns. */
	save(record: CommandRecord): void;
	/** Honours, player stats and head-to-head of every fact saved (#731). */
	projections(): Projections;
	/**
	 * Writes a consistent copy of the career to `path` with SQLite's backup,
	 * a few pages at a time, so the commands that come meanwhile do not wait
	 * for the whole copy (plan 28, V2). It finishes even if the store closes.
	 */
	copy(path: string): Promise<void>;
	close(): void;
}

/** Pages per step of a copy: about 1 MB with SQLite's 4 KB pages. */
const COPY_RATE = 256;

type Row = Record<string, unknown>;

/** A career of a newer schema than this build reads: it is not opened (P7). */
export class CareerTooNew extends Error {
	constructor(
		readonly version: number,
		readonly supported: number,
	) {
		super(
			`The career has schema version ${version}; this build reads up to ${supported}`,
		);
	}
}

/**
 * A connection in WAL (plan 28, G3): a COMMIT reaches the log on disk before
 * the answer, so a killed process reopens at its last COMMIT.
 */
const connect = (path: string) => {
	const db = new DatabaseSync(path);
	try {
		db.exec("PRAGMA journal_mode = WAL");
		db.exec("PRAGMA synchronous = FULL");
	} catch (error) {
		db.close();
		throw error;
	}
	return db;
};

/** Moves the log into the file, so a closed career is one file, and closes it. */
const close = (db: DatabaseSync) => {
	try {
		db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
	} finally {
		db.close();
	}
};

/** The career's file and the WAL files SQLite keeps beside it. */
const removeCareer = (path: string) => {
	for (const suffix of ["", "-wal", "-shm"])
		rmSync(`${path}${suffix}`, { force: true });
};

const transaction = (db: DatabaseSync, write: () => void) => {
	db.exec("BEGIN IMMEDIATE");
	try {
		write();
		db.exec("COMMIT");
	} catch (error) {
		if (db.isTransaction) db.exec("ROLLBACK");
		throw error;
	}
};

/** Encodes every fact first, so a fact that cannot be stored writes nothing. */
const encode = (facts: readonly Fact[]) =>
	facts.map((fact) => [fact.position, fact.type, encodeFact(fact)] as const);

/** Encodes the record now and returns the writes for its transaction. */
const writes = (record: CommandRecord) => {
	const lines = encode(record.last.facts);
	return (db: DatabaseSync) => {
		const { position } = db.prepare("SELECT position FROM state").get() as Row;
		if (position !== record.last.expectedPosition) {
			throw new Error(
				`The career is at position ${position}, not ${record.last.expectedPosition}`,
			);
		}
		const insert = db.prepare(
			"INSERT INTO facts (position, type, fact) VALUES (?, ?, ?)",
		);
		for (const line of lines) insert.run(...line);
		project(
			db,
			record.last.expectedPosition,
			record.last.facts,
			record.position,
		);
		db.prepare(
			"UPDATE state SET position = ?, state = ?, last_expected = ?, last_key = ?",
		).run(
			record.position,
			record.state,
			record.last.expectedPosition,
			record.last.key,
		);
		db.prepare(
			"UPDATE meta SET game_date = ?, sim_version = coalesce(?, sim_version)",
		).run(record.gameDate, record.simVersion ?? null);
		// A series saved again keeps its row, and so its place in the load order.
		const series = db.prepare(
			"INSERT INTO series (id, record) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET record = excluded.record",
		);
		for (const { id, record: json } of record.series ?? [])
			series.run(id, json);
	};
};

const load = (db: DatabaseSync): LoadedCareer => {
	const meta = db.prepare("SELECT * FROM meta").get() as Row;
	const content = db.prepare("SELECT json FROM content").get() as Row;
	const state = db.prepare("SELECT * FROM state").get() as Row;
	const facts = db
		.prepare("SELECT fact FROM facts WHERE position >= ? ORDER BY position")
		.all(state.last_expected as number)
		.map((row) => JSON.parse(row.fact as string) as Fact);
	return {
		meta: {
			schemaVersion: meta.schema_version as number,
			gameVersion: meta.game_version as string,
			contentVersion: meta.content_version as number,
			simVersion: meta.sim_version as number,
			gameDate: meta.game_date as string,
		},
		content: content.json as string,
		position: state.position as number,
		state: state.state as string,
		series: db
			.prepare("SELECT id, record FROM series ORDER BY rowid")
			.all()
			.map((row) => ({ id: row.id as string, record: row.record as string })),
		last: {
			expectedPosition: state.last_expected as number,
			key: state.last_key as string,
			facts,
		},
	};
};

/**
 * Brings the career to the schema of `migrations`, all in one transaction: a
 * migration that fails leaves the file as it was. A career already there is
 * not written.
 */
const migrate = (db: DatabaseSync, migrations: readonly Migration[]) => {
	const { schema_version: version } = db
		.prepare("SELECT schema_version FROM meta")
		.get() as { schema_version: number };
	const supported = schemaVersionOf(migrations);
	if (version > supported) throw new CareerTooNew(version, supported);
	if (version === supported) return;
	transaction(db, () => {
		for (const [index, { sql, state, content }] of migrations.entries()) {
			const to = index + 2;
			if (to <= version) continue;
			if (sql) db.exec(sql);
			if (state) {
				const saved = db.prepare("SELECT state FROM state").get() as Row;
				db.prepare("UPDATE state SET state = ?").run(
					state(saved.state as string),
				);
			}
			if (content) {
				const saved = db.prepare("SELECT json FROM content").get() as Row;
				db.prepare("UPDATE content SET json = ?").run(
					content(saved.json as string),
				);
			}
			db.prepare("UPDATE meta SET schema_version = ?").run(to);
		}
	});
};

const storeOf = (db: DatabaseSync): CareerStore => ({
	load: () => load(db),
	save: (record) => {
		const apply = writes(record);
		transaction(db, () => apply(db));
	},
	projections: () => readProjections(db),
	copy: async (path) => {
		await backup(db, path, { rate: COPY_RATE });
	},
	close: () => close(db),
});

/**
 * Creates the file of a new career with its first command (`career.create`)
 * and, when given, its label (#967), all in one transaction: a process killed
 * meanwhile leaves the career whole or absent. It never touches a file that
 * already exists. Its tables are v1 plus the SQL of each migration, so a new
 * career and a migrated one have the same schema.
 */
export const createCareer = (
	path: string,
	career: {
		readonly meta: CareerMeta;
		/** The career's content copy, already serialized by its module. */
		readonly content: string;
		readonly record: CommandRecord;
		/** What the career manager lists; it needs the columns of v2. */
		readonly label?: CareerLabel;
	},
	migrations: readonly Migration[] = MIGRATIONS,
): CareerStore => {
	if (existsSync(path)) throw new Error(`A career already exists at ${path}`);
	const first = writes(career.record);
	let db: DatabaseSync;
	try {
		db = connect(path);
	} catch (error) {
		removeCareer(path);
		throw error;
	}
	try {
		transaction(db, () => {
			db.exec(SCHEMA_V1);
			for (const { sql } of migrations) if (sql) db.exec(sql);
			const { meta, record } = career;
			db.prepare(
				"INSERT INTO meta (id, schema_version, game_version, content_version, sim_version, game_date) VALUES (1, ?, ?, ?, ?, ?)",
			).run(
				schemaVersionOf(migrations),
				meta.gameVersion,
				meta.contentVersion,
				meta.simVersion,
				record.gameDate,
			);
			db.prepare("INSERT INTO content (id, json) VALUES (1, ?)").run(
				career.content,
			);
			db.prepare(
				"INSERT INTO state (id, position, state, last_expected, last_key) VALUES (1, 0, '', 0, '')",
			).run();
			createProjections(db);
			if (career.label) {
				const { name, ironman, team, contentLabel, lastOpened } = career.label;
				db.prepare(
					"UPDATE meta SET name = ?, ironman = ?, team = ?, content_label = ?, last_opened = ?",
				).run(name, ironman ? 1 : 0, team, contentLabel, lastOpened);
			}
			first(db);
		});
	} catch (error) {
		db.close();
		removeCareer(path);
		throw error;
	}
	return storeOf(db);
};

/**
 * Opens the file of a saved career, migrated to the schema of `migrations`
 * (P7); it never creates one. A career of a newer schema throws `CareerTooNew`
 * and nothing is written.
 */
export const openCareer = (
	path: string,
	migrations: readonly Migration[] = MIGRATIONS,
): CareerStore => {
	if (!existsSync(path)) throw new Error(`Career not found: ${path}`);
	const db = connect(path);
	try {
		const meta = db
			.prepare(
				"SELECT name FROM sqlite_schema WHERE type = 'table' AND name = 'meta'",
			)
			.get();
		if (!meta) throw new Error(`${path} is not a career`);
		migrate(db, migrations);
		syncProjections(db);
	} catch (error) {
		db.close();
		throw error;
	}
	return storeOf(db);
};
