import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
	CareerTooNew,
	CareerUnreadable,
	createCareer,
	type Migration,
	openCareer,
	recordOf,
	SCHEMA_VERSION,
} from "../index";
import {
	add,
	content,
	meta,
	peek,
	snapshot,
	tempDir,
	toy,
	writeFrozen,
} from "./toy";

// Plan 13, P7 (#730): a career of an earlier schema is migrated when it is
// opened, in one transaction, and a career of a newer schema is not opened.

const dir = tempDir();
const file = () => join(dir(), "career.sqlite");
const fixtures = join(import.meta.dirname, "fixtures");

/** Writes the frozen career of `name` (a SQL file) to the test's file. */
function fixture(name = "schema-v1.sql") {
	return writeFrozen(file(), name);
}

/** Everything the file holds, table by table, and its schema. */
const dump = (path: string) =>
	peek(path, (db) => {
		const tables = db
			.prepare(
				"SELECT name, sql FROM sqlite_schema WHERE type = 'table' ORDER BY name",
			)
			.all();
		return {
			tables,
			rows: tables.map(({ name }) =>
				db.prepare(`SELECT * FROM ${String(name)} ORDER BY 1`).all(),
			),
		};
	});

const schemaOf = (path: string) => dump(path).tables;

/** A new toy career at `path`, made by a build with `migrations`. */
function newCareer(path: string, migrations?: readonly Migration[]) {
	const start = { id: 1, position: 0, state: { total: 0, day: 0 } };
	const { session } = toy.handle(start, add(start, 1));
	createCareer(
		path,
		{ meta, content, record: recordOf(session, snapshot) },
		migrations,
	).close();
	return path;
}

/** A migration that counts its runs: adds the career's name and marks the state. */
function naming() {
	const runs = { state: 0 };
	const migration: Migration = {
		sql: "ALTER TABLE meta ADD COLUMN name TEXT NOT NULL DEFAULT 'Forge'",
		state: (state) => {
			runs.state++;
			return JSON.stringify({ ...JSON.parse(state), named: true });
		},
	};
	return { migration, runs };
}

/** A second migration that needs the first one's column. */
const renaming: Migration = {
	sql: "UPDATE meta SET name = name || ' 2'",
};

describe("migrations (P7)", () => {
	it("migrates a career of an earlier schema when it opens", () => {
		const path = fixture();
		const before = dump(path);
		const { migration, runs } = naming();

		const store = openCareer(path, [migration]);
		const loaded = store.load();
		store.close();

		expect(runs.state).toBe(1);
		expect(loaded.meta.schemaVersion).toBe(2);
		expect(JSON.parse(loaded.state)).toEqual({
			total: 3,
			day: 2,
			named: true,
		});
		expect(
			peek(path, (db) => db.prepare("SELECT name FROM meta").get()),
		).toEqual({ name: "Forge" });
		// Facts, content and series rows are not touched.
		const after = dump(path);
		const rowsOf = (file: typeof before, table: string) =>
			file.rows[file.tables.findIndex(({ name }) => name === table)];
		for (const table of ["facts", "content", "series"])
			expect(rowsOf(after, table)).toEqual(rowsOf(before, table));
	});

	it("rewrites the content copy with its content function", () => {
		const path = fixture();
		const before = dump(path);
		const migration: Migration = {
			content: (json) =>
				JSON.stringify({ ...JSON.parse(json), migrated: true }),
		};

		const store = openCareer(path, [migration]);
		const loaded = store.load();
		store.close();

		expect(JSON.parse(loaded.content)).toEqual({
			teams: [{ id: "t1", name: "Forge" }],
			season: 2026,
			migrated: true,
		});
		// The state, facts and series rows are not touched.
		const after = dump(path);
		// Each table by name: opening may add tables, such as the projections (#731).
		const rows = (dumped: typeof before, table: string) =>
			dumped.rows[dumped.tables.findIndex(({ name }) => name === table)];
		for (const table of ["facts", "state", "series"])
			expect(rows(after, table)).toEqual(rows(before, table));
	});

	it("does nothing when it migrates twice", () => {
		const path = fixture();
		const { migration, runs } = naming();
		openCareer(path, [migration]).close();
		const once = dump(path);

		openCareer(path, [migration]).close();
		expect(runs.state).toBe(1);
		expect(dump(path)).toEqual(once);
	});

	it("runs only the migrations after the career's version, in order", () => {
		const path = fixture();
		const { migration, runs } = naming();
		openCareer(path, [migration]).close();

		const store = openCareer(path, [migration, renaming]);
		expect(store.load().meta.schemaVersion).toBe(3);
		store.close();
		expect(runs.state).toBe(1);
		expect(
			peek(path, (db) => db.prepare("SELECT name FROM meta").get()),
		).toEqual({ name: "Forge 2" });
	});

	it("leaves the file as it was when a migration fails", () => {
		const path = fixture();
		const before = dump(path);
		const { migration } = naming();
		const broken: Migration = { sql: "ALTER TABLE nowhere ADD COLUMN x TEXT" };

		expect(() => openCareer(path, [migration, broken])).toThrow(/nowhere/);
		expect(dump(path)).toEqual(before);
	});

	// #2070: SQLite reads that JSON itself, and its error is not the parser's.
	it("tells a fact with malformed JSON that a migration reads", () => {
		const path = fixture();
		const db = new DatabaseSync(path);
		db.exec("UPDATE facts SET fact = '{'");
		db.close();
		const before = dump(path);
		const reading: Migration = {
			sql: "UPDATE meta SET game_version = (SELECT json_extract(fact, '$.type') FROM facts WHERE position = 0)",
		};

		expect(() => openCareer(path, [reading])).toThrow(CareerUnreadable);
		expect(dump(path)).toEqual(before);
	});

	it("does not open a career of a newer schema, and writes nothing", () => {
		const path = fixture();
		const { migration } = naming();
		openCareer(path, [migration, renaming]).close();
		const bytes = readFileSync(path);
		const files = readdirSync(dir());

		let error: unknown;
		try {
			openCareer(path, [migration]);
		} catch (thrown) {
			error = thrown;
		}
		expect(error).toBeInstanceOf(CareerTooNew);
		expect(error).toMatchObject({ version: 3, supported: 2 });
		expect(readFileSync(path)).toEqual(bytes);
		expect(readdirSync(dir())).toEqual(files);
	});

	it("opens a career with nothing to write while another connection writes", () => {
		const path = fixture();
		openCareer(path, []).close();
		const other = new DatabaseSync(path);
		try {
			other.exec("BEGIN IMMEDIATE");
			expect(() => openCareer(path, []).close()).not.toThrow();
		} finally {
			other.close();
		}
	});

	it("creates a new career with the schema a migrated one has", () => {
		const { migration } = naming();
		const migrations = [migration, renaming];
		const created = newCareer(join(dir(), "new.sqlite"), migrations);
		openCareer(fixture(), migrations).close();

		expect(schemaOf(created)).toEqual(schemaOf(file()));
		expect(
			peek(created, (db) =>
				db.prepare("SELECT schema_version FROM meta").get(),
			),
		).toEqual({ schema_version: 3 });
	});
});

describe("the careers of earlier builds", () => {
	const frozen = readdirSync(fixtures).filter((name) =>
		/^schema-v\d+\.sql$/.test(name),
	);

	it("migrates v11 without inventing a previous season", () => {
		const path = fixture("schema-v11.sql");
		const store = openCareer(path);
		const saved = store.load();
		store.close();
		expect(saved.meta.schemaVersion).toBeGreaterThan(11);
		expect(JSON.parse(saved.content)).not.toHaveProperty("previousSeason");
	});

	it("keeps a frozen career of every earlier schema version", () => {
		const versions = Math.max(1, SCHEMA_VERSION - 1);
		for (let version = 1; version <= versions; version++)
			expect(frozen).toContain(`schema-v${version}.sql`);
	});

	it.each(frozen)(
		"%s opens with this build, migrated to its schema",
		(name) => {
			const path = fixture(name);
			const saved = peek(path, (db) =>
				db.prepare("SELECT position FROM state").get(),
			);
			const store = openCareer(path);
			const loaded = store.load();
			store.close();
			expect(loaded.meta.schemaVersion).toBe(SCHEMA_VERSION);
			expect(loaded.position).toBe(saved?.position);

			expect(schemaOf(path)).toEqual(
				schemaOf(newCareer(join(dir(), "new.sqlite"))),
			);
		},
	);
});
