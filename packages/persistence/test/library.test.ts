import {
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	truncateSync,
	writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SIM_VERSION } from "@rift-legends/core";
import { describe, expect, it, vi } from "vitest";
import {
	type CareerLibrary,
	careerLibrary,
	persistCommand,
	SCHEMA_VERSION,
} from "../index";
import {
	add,
	emit,
	firstCareer,
	label,
	peek,
	snapshot,
	storedFacts,
	tempDir,
	toy,
} from "./toy";

// Plan 28, #804: the career library lists the careers of a folder reading
// only their `meta`, creates a career without leaving half a file, checks a
// career before opening it and deletes a career with every file it has.

const root = tempDir();
/** The careers folder, inside the test's directory so escapes stay visible. */
const folder = () => join(root(), "careers");

/** A clock that moves one minute per reading, from 1 December 2026. */
const clock = () => {
	let minute = 0;
	return () => new Date(Date.UTC(2026, 11, 1, 10, minute++));
};

const library = (now = clock()) => careerLibrary(folder(), now);

const newCareer = (
	overrides: Partial<typeof label> = {},
	first?: Parameters<typeof firstCareer>[0],
) => {
	const { career } = firstCareer(first);
	return { ...career, label: { ...label, ...overrides } };
};

const create = (careers: CareerLibrary, id: string, name = id) =>
	careers.create(id, newCareer({ name })).close();

const file = (id: string) => join(folder(), `${id}.sqlite`);

const setMeta = (id: string, sql: string) => {
	const db = new DatabaseSync(file(id));
	db.exec(sql);
	db.close();
};

/** Every file under `dir`, with its bytes, to prove nothing changed. */
const snapshotOf = (dir: string) =>
	readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => {
			const path = join(entry.parentPath, entry.name);
			return [
				relative(dir, path).replaceAll("\\", "/"),
				readFileSync(path).toString("base64"),
			] as const;
		})
		.sort(([a], [b]) => a.localeCompare(b));

const codeOf = (run: () => unknown) => {
	try {
		run();
	} catch (error) {
		return (error as { code?: unknown }).code;
	}
	throw new Error("It did not throw");
};

/** The code of a refusal of `remove`, which waits for the career's copies. */
const removeCode = async (run: () => Promise<unknown>) => {
	try {
		await run();
	} catch (error) {
		return (error as { code?: unknown }).code;
	}
	throw new Error("It did not throw");
};

// Ids that would name a file outside `careers/<id>.sqlite`, or no file.
const notIds = ["..", ".", "../outside", "a/b", "a\\b", "/abs", "", "x.y"];

describe("listing the careers (L1)", () => {
	it("lists nothing in an empty or missing folder, and creates no folder", () => {
		expect(library().list()).toEqual([]);
		expect(existsSync(folder())).toBe(false);
		mkdirSync(folder());
		expect(library().list()).toEqual([]);
	});

	it("lists each career with what its meta says, its size and its status", () => {
		const careers = library();
		careers
			.create("c1", newCareer({ name: "Mi carrera", ironman: true }))
			.close();

		expect(careers.list()).toEqual([
			{
				id: "c1",
				status: "ok",
				name: "Mi carrera",
				ironman: true,
				team: "t1",
				contentLabel: "real",
				gameDate: "2026-01-02",
				lastOpened: "2026-12-01T10:00:00.000Z",
				size: statSync(file("c1")).size,
			},
		]);
	});

	it("puts the last opened career first", () => {
		const careers = library();
		for (const id of ["a", "b", "c"]) create(careers, id);
		careers.open("a").close();
		expect(careers.list().map(({ id }) => id)).toEqual(["a", "c", "b"]);
	});

	it("counts the write-ahead log in the size of a career", () => {
		const careers = library();
		create(careers, "c1");
		const size = statSync(file("c1")).size;
		writeFileSync(`${file("c1")}-wal`, "x".repeat(100));
		expect(careers.list()).toMatchObject([{ size: size + 100 }]);
	});

	it("marks as damaged a file that is not a career, after the careers", () => {
		const careers = library();
		create(careers, "real");
		writeFileSync(file("empty"), "");
		writeFileSync(file("text"), "not a database");
		const other = new DatabaseSync(file("other"));
		other.exec("CREATE TABLE meta (key TEXT, value TEXT)");
		other.exec("INSERT INTO meta VALUES ('owner', 'another app')");
		other.close();

		expect(careers.list()).toEqual([
			expect.objectContaining({ id: "real", status: "ok" }),
			{ id: "empty", status: "damaged", size: 0, copies: 0 },
			{
				id: "other",
				status: "damaged",
				size: statSync(file("other")).size,
				copies: 0,
			},
			{ id: "text", status: "damaged", size: 14, copies: 0 },
		]);
	});

	it("counts only career files: no journals, other names or folders", () => {
		const careers = library();
		create(careers, "c1");
		for (const name of [
			"gone.sqlite-wal",
			"gone.sqlite-shm",
			"gone.sqlite-journal",
			"notes.txt",
			"not an id.sqlite",
			"x.y.sqlite",
		])
			writeFileSync(join(folder(), name), "x");
		mkdirSync(join(folder(), "backups", "c1"), { recursive: true });
		mkdirSync(join(folder(), "dir.sqlite"));

		expect(careers.list().map(({ id }) => id)).toEqual(["c1"]);
	});

	it("tells an older schema (upgrade) from a newer one (too-new)", () => {
		const careers = library();
		create(careers, "old");
		create(careers, "new");
		setMeta("old", `UPDATE meta SET schema_version = ${SCHEMA_VERSION - 1}`);
		setMeta("new", `UPDATE meta SET schema_version = ${SCHEMA_VERSION + 1}`);

		expect(careers.list().map(({ id, status }) => ({ id, status }))).toEqual([
			{ id: "new", status: "too-new" },
			{ id: "old", status: "upgrade" },
		]);
	});

	it("marks as damaged a career whose meta is not what this build wrote", () => {
		const careers = library();
		create(careers, "c1");
		setMeta("c1", "ALTER TABLE meta DROP COLUMN name");
		expect(careers.list()).toEqual([
			{
				id: "c1",
				status: "damaged",
				size: statSync(file("c1")).size,
				copies: 0,
			},
		]);
	});

	it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
		"says it could not read a file it may not open, and lists the rest",
		() => {
			const careers = library();
			create(careers, "c1");
			writeFileSync(file("locked"), "");
			chmodSync(file("locked"), 0o000);
			expect(careers.list().map(({ id, status }) => ({ id, status }))).toEqual([
				{ id: "c1", status: "ok" },
				{ id: "locked", status: "unreadable" },
			]);
		},
	);

	it.each([
		["the disk fails", 266, "disk-error"],
		["another program holds it", 5, "read-only"],
	])(
		"says why it could not read a career when %s, and reads it later (#1866)",
		async (_case, errcode, reason) => {
			const careers = library();
			create(careers, "c1");
			create(careers, "c2");
			writeFileSync(file("text"), "not a database");
			const before = snapshotOf(folder());
			const prepare = DatabaseSync.prototype.prepare;
			const spy = vi
				.spyOn(DatabaseSync.prototype, "prepare")
				.mockImplementation(function (this: DatabaseSync, sql: string) {
					if (this.location() !== file("c1")) return prepare.call(this, sql);
					throw Object.assign(new Error("not read"), {
						code: "ERR_SQLITE_ERROR",
						errcode,
					});
				});
			try {
				expect(careers.list()).toEqual([
					expect.objectContaining({ id: "c2", status: "ok" }),
					{ id: "c1", status: "unreadable", reason },
					expect.objectContaining({ id: "text", status: "damaged" }),
				]);
			} finally {
				spy.mockRestore();
			}
			expect(snapshotOf(folder())).toEqual(before);
			expect(careers.list().map(({ id, status }) => [id, status])).toEqual([
				["c2", "ok"],
				["c1", "ok"],
				["text", "damaged"],
			]);
		},
	);

	it("changes no byte of the files it lists", () => {
		const careers = library();
		create(careers, "c1");
		writeFileSync(file("text"), "not a database");
		const before = snapshotOf(folder());
		careers.list();
		expect(snapshotOf(folder())).toEqual(before);
	});
});

describe("creating a career (N2, N4)", () => {
	it("writes the name, ironman, team and content to meta, opened now", () => {
		const careers = library();
		const store = careers.create(
			"c1",
			newCareer({ name: "Nombre", ironman: true, team: "t9" }),
		);
		store.close();
		expect(
			peek(file("c1"), (db) =>
				db
					.prepare(
						"SELECT name, ironman, team, content_label, last_opened FROM meta",
					)
					.get(),
			),
		).toEqual({
			name: "Nombre",
			ironman: 1,
			team: "t9",
			content_label: "real",
			last_opened: "2026-12-01T10:00:00.000Z",
		});
	});

	it("keeps the name and ironman out of the facts, the state and the series", () => {
		const careers = library();
		create(careers, "a", "Una");
		careers.create("b", newCareer({ name: "Otra", ironman: true })).close();

		const saved = (id: string) =>
			peek(file(id), (db) => ({
				facts: db.prepare("SELECT * FROM facts").all(),
				state: db.prepare("SELECT * FROM state").all(),
				series: db.prepare("SELECT * FROM series").all(),
				content: db.prepare("SELECT * FROM content").all(),
			}));
		expect(saved("b")).toEqual(saved("a"));
	});

	it("leaves no file behind when a write fails half way", () => {
		const careers = library();
		const career = newCareer();
		// SQLite refuses bytes in a text column of the series, after the schema,
		// the meta and the facts are written: a full disk fails at that place.
		const record = {
			...career.record,
			series: [{ id: "s1", record: new Uint8Array([1]) as unknown as string }],
		};
		expect(() => careers.create("c1", { ...career, record })).toThrow(/BLOB/);
		expect(readdirSync(folder())).toEqual([]);
		expect(careers.list()).toEqual([]);
	});

	it("never writes over a career that already exists", () => {
		const careers = library();
		create(careers, "c1", "Primera");
		const before = snapshotOf(folder());
		expect(() => careers.create("c1", newCareer({ name: "Segunda" }))).toThrow(
			/already/,
		);
		expect(snapshotOf(folder())).toEqual(before);
	});

	it.each(notIds)("creates no file for the id %j", (id) => {
		const careers = library();
		expect(codeOf(() => careers.create(id, newCareer()))).toBe(
			"unknown-career",
		);
		expect(readdirSync(root())).toEqual([]);
	});
});

describe("opening a career (L6)", () => {
	it("opens a career that passes quick_check and stamps when it was opened", () => {
		const now = clock();
		const careers = library(now);
		const { session } = firstCareer();
		create(careers, "c1");
		const store = careers.open("c1");
		const { session: next } = persistCommand(
			store,
			toy.handle,
			session,
			add(session, 2),
			snapshot,
		);
		expect(store.load().position).toBe(next.position);
		store.close();
		expect(careers.list()).toEqual([
			expect.objectContaining({ lastOpened: "2026-12-01T10:01:00.000Z" }),
		]);
	});

	it("does not know an id with no file, nor one that is not an id", () => {
		const careers = library();
		expect(codeOf(() => careers.open("missing"))).toBe("unknown-career");
		for (const id of notIds)
			expect(codeOf(() => careers.open(id))).toBe("unknown-career");
		expect(existsSync(folder())).toBe(false);
	});

	it("refuses an empty file, text and another app's database with a meta table", () => {
		const careers = library();
		mkdirSync(folder());
		writeFileSync(file("empty"), "");
		writeFileSync(file("text"), "not a database");
		const other = new DatabaseSync(file("other"));
		other.exec("CREATE TABLE meta (key TEXT, value TEXT)");
		other.close();
		for (const id of ["empty", "text", "other"])
			expect(codeOf(() => careers.open(id))).toBe("career-damaged");
	});

	it("refuses a truncated career, which quick_check catches", () => {
		const careers = library();
		const big = { type: "toy.x", text: "x".repeat(2000) };
		careers
			.create(
				"c1",
				newCareer({}, (session) =>
					emit(
						session,
						Array.from({ length: 200 }, () => big),
					),
				),
			)
			.close();
		expect(storedFacts(file("c1"))).toHaveLength(200);

		truncateSync(file("c1"), Math.floor(statSync(file("c1")).size / 2));
		expect(codeOf(() => careers.open("c1"))).toBe("career-damaged");
	});

	it("refuses a career from a newer build without touching it", () => {
		const careers = library();
		create(careers, "c1");
		setMeta("c1", `UPDATE meta SET schema_version = ${SCHEMA_VERSION + 1}`);
		const before = snapshotOf(folder());
		expect(codeOf(() => careers.open("c1"))).toBe("career-too-new");
		expect(snapshotOf(folder())).toEqual(before);
	});

	// Its projections may be of another fold too: opening it would rebuild them.
	it("refuses a career of newer rules without touching it (#1835)", () => {
		const careers = library();
		create(careers, "c1");
		setMeta("c1", `UPDATE meta SET sim_version = ${SIM_VERSION + 1}`);
		setMeta("c1", "UPDATE projections_meta SET version = version + 1");
		const before = snapshotOf(folder());
		let read = false;
		expect(
			codeOf(() =>
				careers.open("c1", () => {
					read = true;
				}),
			),
		).toBe("career-too-new");
		expect(read).toBe(false);
		expect(snapshotOf(folder())).toEqual(before);
	});

	it("writes nothing to a career the caller refuses once it has read it", () => {
		const careers = library();
		create(careers, "c1");
		const before = snapshotOf(folder());
		const refused = new Error("newer rules");
		let read: unknown;
		expect(() =>
			careers.open("c1", (store) => {
				read = store.load().position;
				throw refused;
			}),
		).toThrow(refused);
		expect(read).toBe(firstCareer().session.position);
		expect(snapshotOf(folder())).toEqual(before);
		// Refused, it is not left open.
		careers.open("c1").close();
	});

	it("opens a career once at a time", () => {
		const careers = library();
		create(careers, "c1");
		const store = careers.open("c1");
		expect(codeOf(() => careers.open("c1"))).toBe("career-busy");
		store.close();
		careers.open("c1").close();
	});
});

describe("deleting a career (B6)", () => {
	/** A closed career with its journals and two backups. */
	const withFiles = (careers: CareerLibrary, id: string) => {
		create(careers, id);
		for (const suffix of ["-wal", "-shm", "-journal"])
			writeFileSync(`${file(id)}${suffix}`, "x");
		const backups = join(folder(), "backups", id);
		mkdirSync(backups, { recursive: true });
		writeFileSync(join(backups, "month-2026-01.sqlite"), "x");
		writeFileSync(join(backups, "safety.sqlite"), "x");
	};

	it("deletes the file, its journals and its backups, and nothing else", async () => {
		const careers = library();
		withFiles(careers, "gone");
		withFiles(careers, "kept");
		const kept = snapshotOf(folder()).filter(([path]) =>
			/^(backups\/)?kept\b/.test(path),
		);

		await careers.remove("gone");

		expect(snapshotOf(folder())).toEqual(kept);
		expect(readdirSync(join(folder(), "backups"))).toEqual(["kept"]);
		expect(careers.list().map(({ id }) => id)).toEqual(["kept"]);
	});

	it("does not know an id with no file and deletes nothing", async () => {
		const careers = library();
		withFiles(careers, "kept");
		mkdirSync(join(folder(), "backups", "orphan"));
		const before = snapshotOf(folder());
		expect(await removeCode(() => careers.remove("orphan"))).toBe(
			"unknown-career",
		);
		expect(snapshotOf(folder())).toEqual(before);
	});

	it.each(notIds)("deletes nothing for the id %j", async (id) => {
		const careers = library();
		withFiles(careers, "kept");
		// Files an escaping id would reach: next to and above the folder.
		writeFileSync(join(root(), "outside.sqlite"), "x");
		writeFileSync(join(folder(), "backups", "x.y"), "x");
		const before = snapshotOf(root());

		expect(await removeCode(() => careers.remove(id))).toBe("unknown-career");
		expect(snapshotOf(root())).toEqual(before);
	});

	it("does not delete an open career", async () => {
		const careers = library();
		withFiles(careers, "c1");
		const store = careers.open("c1");
		const before = snapshotOf(folder());
		expect(await removeCode(() => careers.remove("c1"))).toBe("career-busy");
		expect(snapshotOf(folder())).toEqual(before);
		store.close();
		await careers.remove("c1");
		expect(careers.list()).toEqual([]);
	});

	// #1366: deleting removed the career and then its copies, so a process
	// killed in between left copies no list shows. The copies are marked
	// first; a start finishes a marked delete whose career is gone.
	// A delete that fails (a file another program holds, as an antivirus or
	// an export on Windows) leaves the career, which the player keeps: its
	// mark goes back, or the next start would delete it.
	it("a delete that fails keeps its copies and is not finished at the next start", async () => {
		const careers = library();
		withFiles(careers, "gone");
		// A folder where the career's file goes: its removal fails.
		rmSync(file("gone"));
		mkdirSync(join(file("gone"), "x"), { recursive: true });
		await expect(careers.remove("gone")).rejects.toThrow();
		expect(readdirSync(join(folder(), "backups"))).toEqual(["gone"]);
		expect(readdirSync(join(folder(), "backups", "gone")).sort()).toEqual([
			"month-2026-01.sqlite",
			"safety.sqlite",
		]);
		const before = snapshotOf(folder());

		careers.removeLeftovers();

		expect(snapshotOf(folder())).toEqual(before);
	});

	it("a delete cut once the career's file is gone is finished at the next start", () => {
		const careers = library();
		withFiles(careers, "kept");
		withFiles(careers, "gone");
		const kept = snapshotOf(folder()).filter(
			([path]) => !/^(backups\/)?gone\b/.test(path),
		);
		renameSync(
			join(folder(), "backups", "gone"),
			join(folder(), "backups", ".deleting-gone"),
		);
		rmSync(file("gone"));

		careers.removeLeftovers();

		expect(snapshotOf(folder())).toEqual(kept);
		expect(careers.list().map(({ id }) => id)).toEqual(["kept"]);
	});

	// Before its file goes, nothing is deleted yet: the career stays (#1835).
	it("a delete cut before the career's file is gone is undone at the next start", () => {
		const careers = library();
		withFiles(careers, "kept");
		withFiles(careers, "gone");
		const before = snapshotOf(folder());
		renameSync(
			join(folder(), "backups", "gone"),
			join(folder(), "backups", ".deleting-gone"),
		);

		careers.removeLeftovers();

		expect(snapshotOf(folder())).toEqual(before);
	});

	// A file moved away, quarantined or unreadable is not a delete: its copies
	// are the only way to rebuild it.
	it("keeps the copies of a career whose file is gone for an outside reason", () => {
		const careers = library();
		withFiles(careers, "moved");
		rmSync(file("moved"));
		const before = snapshotOf(folder());
		careers.removeLeftovers();
		expect(snapshotOf(folder())).toEqual(before);
	});

	it("finishes no marked delete whose name is not an id", () => {
		const careers = library();
		withFiles(careers, "kept");
		mkdirSync(join(folder(), "backups", ".deleting-not an id!"));
		mkdirSync(join(folder(), "backups", ".deleting-"));
		writeFileSync(join(folder(), "backups", ".deleting-x"), "a file");
		const before = snapshotOf(folder());
		careers.removeLeftovers();
		expect(snapshotOf(folder())).toEqual(before);
		expect(readdirSync(join(folder(), "backups")).sort()).toEqual([
			".deleting-",
			".deleting-not an id!",
			".deleting-x",
			"kept",
		]);
	});

	it.skipIf(process.platform === "win32")(
		"deletes a linked backups folder without following the link",
		async () => {
			const careers = library();
			create(careers, "c1");
			const elsewhere = join(root(), "elsewhere");
			mkdirSync(elsewhere);
			writeFileSync(join(elsewhere, "keep.sqlite"), "x");
			mkdirSync(join(folder(), "backups"));
			symlinkSync(elsewhere, join(folder(), "backups", "c1"));

			await careers.remove("c1");

			expect(existsSync(join(folder(), "backups", "c1"))).toBe(false);
			expect(readdirSync(elsewhere)).toEqual(["keep.sqlite"]);
		},
	);
});

describe("careers of schema v1, before the manager (#804)", () => {
	const frozen = join(import.meta.dirname, "fixtures", "schema-v1.sql");

	/** The frozen v1 career at `careers/<id>.sqlite`. */
	const v1 = (id: string, sql = "") => {
		mkdirSync(folder(), { recursive: true });
		const db = new DatabaseSync(file(id));
		db.exec(readFileSync(frozen, "utf8"));
		db.exec(sql);
		db.close();
	};

	it("lists a v1 career to upgrade, with an empty label, after the others", () => {
		const careers = library();
		create(careers, "new");
		v1("old");
		expect(careers.list()).toEqual([
			expect.objectContaining({ id: "new", status: "ok" }),
			{
				id: "old",
				status: "upgrade",
				name: "",
				ironman: false,
				team: "",
				contentLabel: "",
				gameDate: "2026-01-03",
				lastOpened: "",
				size: statSync(file("old")).size,
			},
		]);
	});

	it("opens a v1 career migrated, with its team and content from career.created", () => {
		const careers = library();
		v1(
			"old",
			`UPDATE facts SET type = 'career.created',
				fact = '{"content":"fictional","position":0,"team":"t1","type":"career.created"}'
				WHERE position = 0`,
		);
		careers.open("old").close();
		expect(careers.list()).toEqual([
			expect.objectContaining({
				id: "old",
				status: "ok",
				name: "",
				ironman: false,
				team: "t1",
				contentLabel: "fictional",
				lastOpened: "2026-12-01T10:00:00.000Z",
			}),
		]);
	});
});

describe("SQL that comes in a career file (X5)", () => {
	/** Rows of `pwned`, which the file's own SQL would fill if it ran. */
	const ran = (id: string) =>
		peek(file(id), (db) => db.prepare("SELECT count(*) AS n FROM pwned").get())
			?.n;

	it("reads text that looks like SQL as text", () => {
		const careers = library();
		const name = "x'); DROP TABLE facts; --";
		careers.create("c1", newCareer({ name })).close();
		const facts = storedFacts(file("c1"));
		expect(careers.list()).toEqual([expect.objectContaining({ name })]);
		careers.open("c1").close();
		expect(storedFacts(file("c1"))).toEqual(facts);
	});

	it.each([
		[
			"a trigger on meta",
			`CREATE TRIGGER t AFTER UPDATE ON meta BEGIN
				INSERT INTO pwned VALUES (1); DELETE FROM facts; END`,
		],
		[
			"a trigger on another table",
			`CREATE TRIGGER t AFTER INSERT ON facts BEGIN
				INSERT INTO pwned VALUES (1); END`,
		],
		["a view", "CREATE VIEW v AS SELECT * FROM facts"],
		[
			"a view as meta",
			`ALTER TABLE meta RENAME TO real_meta;
				CREATE VIEW meta AS SELECT * FROM real_meta`,
		],
	])("lists as damaged and never opens a career with %s", (_case, sql) => {
		const careers = library();
		create(careers, "c1");
		setMeta("c1", `CREATE TABLE pwned (n INTEGER); ${sql}`);
		const before = snapshotOf(folder());

		expect(careers.list()).toEqual([
			{ id: "c1", status: "damaged", size: expect.any(Number), copies: 0 },
		]);
		expect(codeOf(() => careers.open("c1"))).toBe("career-damaged");
		expect(ran("c1")).toBe(0);
		expect(snapshotOf(folder())).toEqual(before);
	});
});
