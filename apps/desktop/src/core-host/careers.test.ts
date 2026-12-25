import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync, StatementSync } from "node:sqlite";
import { SIM_VERSION } from "@rift-legends/core";
import {
	CareerUnreadable,
	careerLibrary,
	openCareer,
	SCHEMA_VERSION,
} from "@rift-legends/persistence";
import { describe, expect, it, vi } from "vitest";
import { careerModule } from "./career";
import {
	careerFolder,
	careerId,
	client,
	forge,
	playFirstDay,
} from "./career.fixtures";
import { careersOperation } from "./careers";
import { addClosedSeasons } from "./closed-seasons.fixtures";
import { MAX_MESSAGE_BYTES } from "./host";

// Plan 28, #805 and #809: the host's `library` operation, which lists,
// deletes and restores the career files through the career library, and
// `career.create` and `career.load` going through it too. The renderer only
// names careers by id, and copies by their name.

const { folder, host } = careerFolder();

const fileOf = (id: string) => join(folder(), `${id}.sqlite`);

/** A career created on `core` with the given name and ironman. */
const newCareer = (
	core = host(),
	label: { name: string; ironman: boolean } = forge,
) => {
	const game = client(core);
	const id = careerId(game.send("career.create", { ...forge, ...label }));
	return { core, game, id };
};

/** The careers as the host lists them, or its failure. */
const list = (core = host()) => client(core).library({ action: "list" });

const backupsOf = (id: string) => join(folder(), "backups", id);

/** The career files: an open career in WAL also has its `-wal` and `-shm`. */
const careerFiles = () =>
	readdirSync(folder()).filter((name) => name.endsWith(".sqlite"));

describe("listing the careers through the host (L1)", () => {
	it("lists nothing before the first career", async () => {
		expect(await list()).toEqual({ ok: true, careers: [] });
	});

	it("lists each career with the name and ironman career.create gave it", async () => {
		const core = host();
		const first = newCareer(core, { name: "Primera", ironman: false });
		const second = newCareer(core, { name: "Segunda", ironman: true });
		const listed = await list(core);
		const entry = (id: string, name: string, ironman: boolean) => ({
			id,
			status: "ok",
			name,
			ironman,
			team: "forge",
			contentLabel: "fictional",
			gameDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
			lastOpened: expect.any(String),
			size: expect.any(Number),
		});
		expect(listed).toEqual({
			ok: true,
			careers: expect.arrayContaining([
				entry(first.id, "Primera", false),
				entry(second.id, "Segunda", true),
			]),
		});
		expect(listed.ok && "careers" in listed && listed.careers).toHaveLength(2);
	});

	it("keeps the name and ironman out of the facts, the state and the series (N2)", () => {
		const { game, id } = newCareer(host(), { name: "Secreta", ironman: true });
		const { day } = game.query("season.overview", {}) as { day: number };
		game.send("season.playDay", { day, maxSeries: 1 });
		const db = new DatabaseSync(fileOf(id), { readOnly: true });
		const tables = ["facts", "state", "series"].map((table) =>
			JSON.stringify(db.prepare(`SELECT * FROM ${table}`).all()),
		);
		db.close();
		for (const rows of tables) {
			expect(rows).not.toContain("Secreta");
			expect(rows).not.toContain("ironman");
		}
	});

	it.each([
		[false, false],
		[true, true],
	])(
		"reopens a career created with sacking %s with the board meter %s (plan 28, J7)",
		(sacking, meter) => {
			const first = host();
			const id = careerId(
				client(first).send("career.create", { ...forge, sacking }),
			);
			first.close();
			const reopened = client(host());
			reopened.send("career.load", { id });
			const overview = reopened.query("career.overview", {}) as object;
			expect("board" in overview).toBe(meter);
		},
	);
});

describe("deleting a career through the host (B6)", () => {
	it("deletes a closed career and nothing else", async () => {
		const kept = newCareer().id;
		const { core, id } = newCareer();
		core.close();
		expect(await client(host()).library({ action: "remove", id })).toEqual({
			ok: true,
		});
		expect(careerFiles()).toEqual([`${kept}.sqlite`]);
		expect(await client(host()).library({ action: "remove", id })).toEqual({
			ok: false,
			error: { code: "unknown-career", params: { id } },
		});
	});

	it("does not delete a career a session still holds: career-busy (M5 ends it first)", async () => {
		const { core, game, id } = newCareer();
		expect(await client(core).library({ action: "remove", id })).toEqual({
			ok: false,
			error: { code: "career-busy", params: {} },
		});
		expect(careerFiles()).toContain(`${id}.sqlite`);
		expect(game.query("season.overview", {})).toBeTruthy();
	});
});

/** Calls `each` with every row SQLite hands over one at a time. */
const eachRow = (each: (row: Record<string, unknown>) => void) => {
	const { iterate } = StatementSync.prototype;
	vi.spyOn(StatementSync.prototype, "iterate").mockImplementation(function* (
		this: StatementSync,
		...args: Parameters<typeof iterate>
	) {
		for (const row of iterate.apply(this, args)) {
			each(row);
			yield row;
		}
		return undefined;
	});
};

describe("career.load through the library (L6)", () => {
	it("refuses a file that is not a career", () => {
		const id = "0b0e7c1e-2f43-4d3a-9a51-6f0e8f1c2d3b";
		newCareer().core.close();
		writeFileSync(fileOf(id), "not a database");
		const game = client(host({ packaged: false }));
		expect(game.attempt("career.load", { id })).toEqual({
			ok: false,
			error: { code: "career-damaged", params: {} },
		});
		expect(game.position()).toBe(0);
	});

	// #966: a state the core cannot read is a damaged career, not a crash.
	it.each([
		["a gap in earlier facts", "DELETE FROM facts WHERE position = 1"],
		["a negative last_expected", "UPDATE state SET last_expected = -1"],
		[
			"last_expected beyond the state",
			"UPDATE state SET last_expected = position + 1",
		],
		[
			"a gap with the same fact count",
			"UPDATE facts SET position = (SELECT position FROM state) WHERE position = 1",
		],
		[
			"a text fact position",
			"UPDATE facts SET fact = json_set(fact, '$.position', CAST(position AS TEXT)) WHERE position = (SELECT last_expected FROM state)",
		],
		["a state ahead of its facts", "UPDATE state SET position = position + 1"],
		[
			"a mismatched fact position",
			"UPDATE facts SET fact = json_set(fact, '$.position', position + 1) WHERE position = (SELECT last_expected FROM state)",
		],
		[
			"a state without objectives",
			"UPDATE state SET state = json_remove(state, '$.objectives')",
		],
		[
			"a season record with no saved series",
			"UPDATE state SET state = json_set(state, '$.season.season.records[0]', 'missing')",
		],
		[
			"a saved series that is not a series record",
			"UPDATE series SET record = '{}'",
		],
		[
			"an archived series that is not a series record",
			"INSERT INTO series SELECT '2025:' || id, '{}' FROM series LIMIT 1",
		],
		[
			"an archived series that names another series",
			"INSERT INTO series SELECT '2025:' || id, json_set(record, '$.id', 'other') FROM series LIMIT 1",
		],
		[
			"an archived series of the season in play",
			"INSERT INTO series SELECT '2026:' || id, record FROM series LIMIT 1",
		],
		[
			"an archived series with a gap before the season in play",
			"INSERT INTO series SELECT '2024:' || id, record FROM series LIMIT 1",
		],
		[
			"an archived series of a year written with a leading zero",
			"INSERT INTO series SELECT '02025:' || id, record FROM series LIMIT 1",
		],
		[
			"saved formats that are not formats",
			"UPDATE state SET state = json_set(state, '$.season.season.formats[0].kind', 'nope')",
		],
		[
			"a saved team without its rank",
			"UPDATE state SET state = json_remove(state, '$.season.season.graph.teams.\"$map\"[0][1].rank')",
		],
		[
			"an open offer of a team the season does not have",
			`UPDATE state SET state = json_set(state, '$.offers', json('[{"offerId":"o","team":"nowhere","expires":9,"kind":"vacancy"}]'))`,
		],
		[
			"a content copy with a player without attributes",
			"UPDATE content SET json = json_remove(json, '$.match.players[0].attributes')",
		],
		[
			"malformed JSON in a loaded fact",
			"UPDATE facts SET fact = '{' WHERE position = (SELECT last_expected FROM state)",
		],
		[
			"malformed JSON in a series of a closed season",
			"INSERT INTO series SELECT '2025:' || id, '{' FROM series LIMIT 1",
		],
		["malformed JSON in the state", "UPDATE state SET state = '{'"],
		[
			"a broken $map tag in the state",
			"UPDATE state SET state = '{\"$map\":1}'",
		],
		[
			"a last command whose facts are not facts",
			"UPDATE facts SET fact = '[]' WHERE position >= (SELECT last_expected FROM state)",
		],
	])("refuses %s as career-damaged", (_case, sql) => {
		const { core, game, id } = newCareer();
		playFirstDay(game);
		core.close();
		const db = new DatabaseSync(fileOf(id));
		db.exec(sql);
		db.close();
		const other = client(host({ packaged: false }));
		expect(other.attempt("career.load", { id })).toEqual({
			ok: false,
			error: { code: "career-damaged", params: {} },
		});
		expect(other.position()).toBe(0);
	});

	// #1966: a career opened again reads the closed seasons it already checked
	// only to know that they are the same.
	describe("the closed seasons of a career opened before", () => {
		/** A career with two closed seasons, 2024 and 2025, and how to change its file. */
		const twoSeasons = () => {
			const { core, game, id } = newCareer();
			playFirstDay(game);
			core.close();
			const edit = (sql: string) => {
				const db = new DatabaseSync(fileOf(id));
				db.exec(sql);
				db.close();
			};
			addClosedSeasons(fileOf(id), 2);
			// Their text differs from the season in play's, which they repeat.
			edit(
				"UPDATE series SET record = json_set(record, '$.year', substr(id, 1, 4)) WHERE id GLOB '[0-9]*:*'",
			);
			const db = new DatabaseSync(fileOf(id));
			const closed = new Set<unknown>(
				db
					.prepare("SELECT record FROM series WHERE id GLOB '[0-9]*:*'")
					.all()
					.map(({ record }) => record),
			);
			db.close();
			/** What `run` gives, and how many records of its closed seasons it read. */
			const counted = async <T>(
				run: (game: ReturnType<typeof client>) => T | Promise<T>,
			) => {
				const parse = vi.spyOn(JSON, "parse");
				const reopened = host({ packaged: false });
				try {
					const result = await run(client(reopened));
					const read = parse.mock.calls.filter(([text]) => closed.has(text));
					return { result, read: read.length, closed: closed.size };
				} finally {
					parse.mockRestore();
					reopened.close();
				}
			};
			const load = () => counted((game) => game.attempt("career.load", { id }));
			const restore = (copy: string) =>
				counted((game) => game.library({ action: "restore", id, copy }));
			return { id, closed, edit, load, restore };
		};

		it("are read once, not every time it opens", async () => {
			const { load } = twoSeasons();
			const first = await load();
			const second = await load();
			expect(first.result).toMatchObject({ ok: true });
			expect(second.result).toEqual(first.result);
			expect(first.closed).toBeGreaterThan(0);
			expect(first.read).toBe(first.closed);
			expect(second.read).toBe(0);
		});

		// #1837: a long career checked for the first time, as an imported one,
		// is never whole in memory.
		it("are checked one record at a time", async () => {
			const { id, closed } = twoSeasons();
			let [waiting, most, read] = [0, 0, 0];
			eachRow((row) => {
				if (closed.has(row.record)) {
					most = Math.max(most, ++waiting);
					read++;
				}
			});
			const { parse } = JSON;
			vi.spyOn(JSON, "parse").mockImplementation((text, reviver) => {
				if (closed.has(text)) waiting--;
				return parse(text, reviver);
			});
			const reopened = host({ packaged: false });
			try {
				const loaded = client(reopened).attempt("career.load", { id });
				expect(loaded).toMatchObject({ ok: true });
			} finally {
				vi.restoreAllMocks();
				reopened.close();
			}
			expect(closed.size).toBeGreaterThan(1);
			expect({ read, most, waiting }).toEqual({
				read: closed.size,
				most: 1,
				waiting: 0,
			});
		});

		// A disk that fails says nothing of the career (#1549).
		it("that the disk fails to read are not damage", async () => {
			const { id, load } = twoSeasons();
			eachRow((row) => {
				if (typeof row.record === "string")
					throw Object.assign(new Error("disk"), {
						code: "ERR_SQLITE_ERROR",
						errcode: 10,
					});
			});
			const failing = await load();
			vi.restoreAllMocks();
			expect(failing.result).toEqual({
				ok: false,
				error: { code: "save-failed", params: { reason: "disk-error" } },
			});
			expect(await list()).toMatchObject({ careers: [{ id, status: "ok" }] });
			expect((await load()).result).toMatchObject({ ok: true });
		});

		// #1978: the copy was checked before it took the career's place.
		it("are read once to restore a copy, and not again when it opens", async () => {
			const { id, load, restore } = twoSeasons();
			mkdirSync(backupsOf(id), { recursive: true });
			copyFileSync(fileOf(id), join(backupsOf(id), "month-2026-01.sqlite"));
			await load();
			const restored = await restore("month-2026-01");
			expect(restored).toMatchObject({
				result: { ok: true },
				read: restored.closed,
			});
			expect(await load()).toMatchObject({ result: { ok: true }, read: 0 });
			expect(await restore("safety")).toMatchObject({
				result: { ok: true },
				read: 0,
			});
		});

		it.each([
			[
				"a record that is not one",
				"UPDATE series SET record = '{}' WHERE id GLOB '2025:*'",
			],
			["no record left", "DELETE FROM series WHERE id GLOB '2025:*'"],
		])("are damage as soon as they hold %s", async (_case, sql) => {
			const { edit, load } = twoSeasons();
			expect((await load()).result).toMatchObject({ ok: true });
			edit(sql);
			// Twice: what a check refused is never remembered as checked.
			for (const _ of [1, 2])
				expect((await load()).result).toMatchObject({
					ok: false,
					error: { code: "career-damaged" },
				});
		});
	});

	it("never runs the SQL a career file brings (X5)", () => {
		const { core, id } = newCareer();
		core.close();
		const db = new DatabaseSync(fileOf(id));
		db.exec(`CREATE TABLE pwned (n INTEGER);
			CREATE TRIGGER t AFTER UPDATE ON meta BEGIN
				INSERT INTO pwned VALUES (1); DELETE FROM facts; END`);
		db.close();

		const game = client(host({ packaged: false }));
		expect(game.attempt("career.load", { id })).toEqual({
			ok: false,
			error: { code: "career-damaged", params: {} },
		});
		const check = new DatabaseSync(fileOf(id), { readOnly: true });
		expect(check.prepare("SELECT count(*) AS n FROM pwned").get()).toEqual({
			n: 0,
		});
		expect(
			(check.prepare("SELECT count(*) AS n FROM facts").get() as { n: number })
				.n,
		).toBeGreaterThan(0);
		check.close();
	});
});

describe("invalid library messages (X5)", () => {
	const raw = async (body: unknown) =>
		(await host().handle({ id: 1, op: "library", body })).result;

	it.each([
		["a body that is not text", { action: "list" }],
		["a number", 7],
		["text that is not JSON", "{action: list"],
		["a body over the size limit", `"${"x".repeat(MAX_MESSAGE_BYTES)}"`],
	])("rejects %s", async (_case, body) => {
		expect(await raw(body)).toEqual({
			ok: false,
			error: { code: "invalid-command", params: { path: "body" } },
		});
	});

	it.each([
		["an unknown action", { action: "rename", id: "x" }, "action"],
		["a path to export to", { action: "list", path: "/tmp/x" }, ""],
		["a parent folder as the id", { action: "remove", id: "../x" }, "id"],
		["a path as the id", { action: "remove", id: "careers/x" }, "id"],
		["a Windows path as the id", { action: "remove", id: "a\\b" }, "id"],
		["a number as the id", { action: "remove", id: 7 }, "id"],
		["SQL as the id", { action: "remove", id: "x'; DROP TABLE meta" }, "id"],
		["a restore with no copy", { action: "restore", id: "x" }, "copy"],
		[
			"a parent folder as the copy",
			{ action: "restore", id: "x", copy: "../y" },
			"copy",
		],
		[
			"a path as the copy",
			{ action: "restore", id: "x", copy: "safety/../../y" },
			"copy",
		],
		[
			"an absolute path as the copy",
			{ action: "restore", id: "x", copy: "/tmp/month-2026-01" },
			"copy",
		],
		[
			"a file name as the copy",
			{ action: "restore", id: "x", copy: "month-2026-01.sqlite" },
			"copy",
		],
		[
			"a month that does not exist",
			{ action: "restore", id: "x", copy: "month-2026-13" },
			"copy",
		],
		["a number as the copy", { action: "restore", id: "x", copy: 1 }, "copy"],
		[
			"a path to restore from",
			{ action: "restore", id: "x", copy: "safety", path: "/tmp/x" },
			"",
		],
		["a parent folder for its copies", { action: "backups", id: ".." }, "id"],
	])("rejects %s without touching the folder", async (_case, request, path) => {
		const { id } = newCareer();
		const before = readdirSync(folder());
		expect(await client(host()).library(request)).toEqual({
			ok: false,
			error: { code: "invalid-command", params: { path } },
		});
		expect(readdirSync(folder())).toEqual(before);
		expect(readdirSync(folder())).toContain(`${id}.sqlite`);
	});
});

/** A copy of the closed career `id`, as the monthly copies name them. */
const copyCareer = (id: string, copy: string) => {
	mkdirSync(backupsOf(id), { recursive: true });
	copyFileSync(fileOf(id), join(backupsOf(id), `${copy}.sqlite`));
};

describe("deep damage with intact metadata (#1549)", () => {
	const corrupt = (path: string, sql: string) => {
		const db = new DatabaseSync(path);
		db.exec(sql);
		db.close();
	};

	it.each([
		["invalid state", "UPDATE state SET state = '{}'"],
		[
			"broken JSON during migration",
			"UPDATE meta SET schema_version = 14; UPDATE state SET state = '{'",
			4, // Opening also makes a pre-migration copy of the damaged career.
		],
		["fact gap", "DELETE FROM facts WHERE position = 0"],
		["broken $map tag", "UPDATE state SET state = '{\"$map\":1}'"],
	])(
		"marks %s on load and recovers only the newest valid ironman copy",
		async (_, sql, copies = 3) => {
			const { core, id } = newCareer(host(), { name: "Hierro", ironman: true });
			core.close();
			for (const month of ["01", "02", "03"]) {
				const copy = `month-2026-${month}`;
				copyCareer(id, copy);
				const path = join(backupsOf(id), `${copy}.sqlite`);
				if (month === "03") corrupt(path, sql);
				const time = new Date(`2026-${month}-01T00:00:00Z`);
				utimesSync(path, time, time);
			}
			corrupt(fileOf(id), sql);
			const game = client(host());
			expect(game.attempt("career.load", { id })).toMatchObject({
				ok: false,
				error: { code: "career-damaged" },
			});
			expect(await game.library({ action: "list" })).toMatchObject({
				careers: [{ id, status: "damaged", copies }],
			});
			const copy = "month-2026-02";
			expect(await game.library({ action: "backups", id })).toMatchObject({
				backups: [{ copy }],
			});
			expect(
				await game.library({ action: "restore", id, copy: "month-2026-01" }),
			).toMatchObject({
				ok: false,
				error: { code: "ironman" },
			});
			expect(await game.library({ action: "restore", id, copy })).toEqual({
				ok: true,
			});
			expect(await game.library({ action: "list" })).toMatchObject({
				careers: [{ id, status: "ok" }],
			});
			expect(await game.library({ action: "backups", id })).toMatchObject({
				ok: false,
				error: { code: "ironman" },
			});
			expect(game.attempt("career.load", { id })).toMatchObject({ ok: true });
		},
	);

	it("preserves safety on direct restore over invalid state", async () => {
		const { core, id } = newCareer();
		core.close();
		copyCareer(id, "safety");
		copyCareer(id, "month-2026-01");
		const safety = join(backupsOf(id), "safety.sqlite");
		const before = readFileSync(safety);
		corrupt(fileOf(id), "UPDATE state SET state = '{}'");
		expect(
			await client(host()).library({
				action: "restore",
				id,
				copy: "month-2026-01",
			}),
		).toEqual({ ok: true });
		expect(readFileSync(safety).equals(before)).toBe(true);
	});
});

describe("what a restore does with the current career (#1948)", () => {
	const setMeta = (id: string, sql: string) => {
		const db = new DatabaseSync(fileOf(id));
		db.exec(sql);
		db.close();
	};
	const refused = (code: string) => ({ ok: false, error: { code } });

	it.each([
		["a sound career", "ok", "SELECT 1", { ok: true }],
		[
			"a damaged state under a sound meta",
			"damaged",
			"UPDATE state SET state = '{}'",
			refused("unknown-backup"),
		],
		[
			"newer rules under the same schema",
			"too-new",
			`UPDATE meta SET sim_version = ${SIM_VERSION + 1}`,
			refused("career-too-new"),
		],
		[
			"newer rules whose state this build does not know",
			"too-new",
			`UPDATE meta SET sim_version = ${SIM_VERSION + 1}; UPDATE state SET state = '{}'`,
			refused("career-too-new"),
		],
		[
			"a newer schema",
			"too-new",
			`UPDATE meta SET schema_version = ${SCHEMA_VERSION + 1}`,
			refused("career-too-new"),
		],
		[
			"an earlier schema with newer rules",
			"too-new",
			`UPDATE meta SET schema_version = ${SCHEMA_VERSION - 1}, sim_version = ${SIM_VERSION + 1}`,
			refused("career-too-new"),
		],
	])("says of %s what the restore then does", async (_, health, sql, undo) => {
		const { core, id } = newCareer();
		core.close();
		copyCareer(id, "month-2026-01");
		setMeta(id, sql);
		const game = client(host());
		expect(await game.library({ action: "check", id })).toEqual({
			ok: true,
			health,
		});

		const copy = "month-2026-01";
		expect(await game.library({ action: "restore", id, copy })).toEqual({
			ok: true,
		});
		expect(existsSync(join(backupsOf(id), "safety.sqlite"))).toBe(
			health !== "damaged",
		);
		expect(
			await game.library({ action: "restore", id, copy: "safety" }),
		).toMatchObject(undo);
	});

	it("refuses a sound ironman career, as the restore does", async () => {
		const { core, id } = newCareer(host(), { name: "Hierro", ironman: true });
		core.close();
		expect(await client(host()).library({ action: "check", id })).toEqual(
			ironmanRefusal,
		);
	});

	it("says the disk failed to read the career, not to save it", async () => {
		const { core, id } = newCareer();
		core.close();
		const broken = careersOperation(
			careerLibrary(folder()),
			() => {},
			() => {
				throw Object.assign(new Error("i/o"), { code: "EIO" });
			},
		);
		expect(await broken({ action: "check", id })).toEqual({
			ok: false,
			error: { code: "career-unreadable", params: { reason: "disk-error" } },
		});
	});

	it("does not call damaged a career another program holds", async () => {
		const { core, id } = newCareer();
		core.close();
		const release = lockFile(fileOf(id));
		try {
			expect(
				await client(host()).library({ action: "check", id }),
			).toMatchObject(refused("career-busy"));
		} finally {
			release();
		}
	});
});

/** Locks the career at `path` as a program holding it would, readers too. */
const lockFile = (path: string) => {
	const holder = new DatabaseSync(path);
	holder.exec("PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE");
	return () => {
		holder.exec("COMMIT");
		holder.close();
	};
};

/** The error SQLite throws when another connection holds the career. */
const lockError = () =>
	Object.assign(new Error("database is locked"), {
		code: "ERR_SQLITE_ERROR",
		errcode: 5,
	});

/** What `run` throws. */
const thrown = (run: () => unknown) => {
	try {
		run();
	} catch (error) {
		return error;
	}
	throw new Error("It did not throw");
};

const ironmanRefusal = { ok: false, error: { code: "ironman", params: {} } };

describe("a career another program holds through the host (#1549)", () => {
	const busy = { ok: false, error: { code: "career-busy", params: {} } };

	it("reports WAL recovery contention during career.load (#1574)", () => {
		const { core, id } = newCareer();
		core.close();
		const game = client(host());
		const exec = DatabaseSync.prototype.exec;
		using _ = vi
			.spyOn(DatabaseSync.prototype, "exec")
			.mockImplementation(function (this: DatabaseSync, sql) {
				if (sql === "PRAGMA journal_mode = WAL")
					throw Object.assign(lockError(), { errcode: 261 });
				return exec.call(this, sql);
			});
		expect(game.attempt("career.load", { id })).toEqual(busy);
		expect(game.position()).toBe(0);
	});

	it("neither lists nor restores the copies of a locked ironman career", async () => {
		const { core, id } = newCareer(host(), { name: "Hierro", ironman: true });
		core.close();
		copyCareer(id, "month-2026-01");
		const before = readFileSync(fileOf(id));
		const library = client(host()).library;
		const release = lockFile(fileOf(id));
		try {
			expect(await library({ action: "backups", id })).toEqual(busy);
			expect(
				await library({ action: "restore", id, copy: "month-2026-01" }),
			).toEqual(busy);
		} finally {
			release();
		}
		expect(readFileSync(fileOf(id)).equals(before)).toBe(true);
		expect(readdirSync(backupsOf(id))).toEqual(["month-2026-01.sqlite"]);
		expect(await library({ action: "list" })).toMatchObject({
			careers: [{ id, status: "ok" }],
		});
		expect(await library({ action: "backups", id })).toEqual(ironmanRefusal);
	});

	it("never loses a locked career that is not ironman", async () => {
		const { core, id } = newCareer();
		core.close();
		copyCareer(id, "month-2026-01");
		const before = readFileSync(fileOf(id));
		const library = client(host()).library;
		const release = lockFile(fileOf(id));
		try {
			expect(
				await library({ action: "restore", id, copy: "month-2026-01" }),
			).toEqual(busy);
		} finally {
			release();
		}
		expect(readFileSync(fileOf(id)).equals(before)).toBe(true);
		expect(client(host()).attempt("career.load", { id })).toMatchObject({
			ok: true,
		});
	});
});

describe("reading a career for the library keeps the cause (#1549)", () => {
	const missing = () => {
		throw new Error("The packaged content was loaded");
	};
	const { readable } = careerModule({
		gameVersion: "0.1.0-test",
		content: { fictional: missing, real: missing },
		report: () => {},
	});
	/** What `readable` throws for career `id` when loading it throws `error`. */
	const readError = (id: string, error: unknown) => {
		const store = openCareer(fileOf(id));
		try {
			return thrown(() =>
				readable(id, {
					...store,
					load: () => {
						throw error;
					},
				}),
			);
		} finally {
			store.close();
		}
	};

	it.each([
		["a lock", lockError()],
		["a bug", new TypeError("a bug")],
	])("passes on %s as it is", (_, error) => {
		const { core, id } = newCareer();
		core.close();
		expect(readError(id, error)).toBe(error);
	});

	it("answers career-invalid for rows this build does not write", () => {
		const { core, id } = newCareer();
		core.close();
		expect(readError(id, new CareerUnreadable("rows"))).toMatchObject({
			code: "career-invalid",
		});
	});
});

describe("an ironman career that is not damaged keeps its copies closed (#1549)", () => {
	it.each([
		["a newer schema", "UPDATE meta SET schema_version = 1000000"],
		[
			"newer rules",
			"UPDATE state SET state = json_set(state, '$.versions.sim', 1000000)",
		],
	])("answers ironman for %s", async (_, sql) => {
		const { core, id } = newCareer(host(), { name: "Hierro", ironman: true });
		core.close();
		copyCareer(id, "month-2026-01");
		const db = new DatabaseSync(fileOf(id));
		db.exec(sql);
		db.close();
		const before = readFileSync(fileOf(id));
		const library = client(host()).library;
		expect(await library({ action: "backups", id })).toEqual(ironmanRefusal);
		expect(
			await library({ action: "restore", id, copy: "month-2026-01" }),
		).toEqual(ironmanRefusal);
		expect(readFileSync(fileOf(id)).equals(before)).toBe(true);
	});

	it.each([false, true])(
		"answers save-failed when the disk fails the read (ironman %s), and restores nothing",
		async (ironman) => {
			const { core, id } = newCareer(host(), { name: "Lleno", ironman });
			core.close();
			copyCareer(id, "month-2026-01");
			const before = readFileSync(fileOf(id));
			const full = () => {
				throw Object.assign(new Error("no space left"), { code: "ENOSPC" });
			};
			const operation = careersOperation(
				careerLibrary(folder()),
				() => {},
				full,
			);
			expect(
				await operation({ action: "restore", id, copy: "month-2026-01" }),
			).toEqual({
				ok: false,
				error: { code: "save-failed", params: { reason: "disk-full" } },
			});
			expect(readFileSync(fileOf(id)).equals(before)).toBe(true);
			expect(readdirSync(backupsOf(id))).toEqual(["month-2026-01.sqlite"]);
		},
	);
});

describe("the copies of a career through the host (B4)", () => {
	it.each([
		["first meta read", 1, "ok"],
		["meta check before migration", 2, "upgrade"],
	] as const)(
		"answers save-failed without restoring when the %s hits SQLITE_IOERR",
		async (_, read, status) => {
			const { core, id } = newCareer();
			core.close();
			const copy = "month-2026-01";
			copyCareer(id, copy);
			const db = new DatabaseSync(fileOf(id));
			db.exec("UPDATE meta SET name = 'Current'");
			if (status === "upgrade") db.exec("UPDATE meta SET schema_version = 16");
			db.close();
			const files = () =>
				[fileOf(id), join(backupsOf(id), `${copy}.sqlite`)].map((path) =>
					readFileSync(path),
				);
			const before = files();
			const game = client(host());
			const prepare = DatabaseSync.prototype.prepare;
			let reads = 0;
			const spy = vi
				.spyOn(DatabaseSync.prototype, "prepare")
				.mockImplementation(function (this: DatabaseSync, sql: string) {
					if (/FROM meta\b/i.test(sql) && ++reads === read) {
						spy.mockRestore();
						throw Object.assign(new Error("disk I/O error"), {
							code: "ERR_SQLITE_ERROR",
							errcode: 10,
						});
					}
					return prepare.call(this, sql);
				});
			try {
				expect(await game.library({ action: "restore", id, copy })).toEqual({
					ok: false,
					error: { code: "save-failed", params: { reason: "disk-error" } },
				});
			} finally {
				spy.mockRestore();
			}
			expect(readdirSync(backupsOf(id))).toEqual([`${copy}.sqlite`]);
			expect(files()).toEqual(before);
			expect(await game.library({ action: "list" })).toMatchObject({
				careers: [{ id, status, name: "Current" }],
			});
		},
	);

	it.each([
		["state", "UPDATE state SET state = '{}'", "unknown-backup"],
		["series", "UPDATE series SET record = '{}'", "unknown-backup"],
		[
			"archived series",
			"INSERT INTO series SELECT '2025:' || id, '{}' FROM series LIMIT 1",
			"unknown-backup",
		],
		["$map tag", "UPDATE state SET state = '{\"$map\":1}'", "unknown-backup"],
		[
			"earlier fact",
			"UPDATE facts SET fact = json_set(fact, '$.position', 99) WHERE position = 0",
			"unknown-backup",
		],
		[
			"newer schema",
			"UPDATE meta SET schema_version = 1000000",
			"career-too-new",
		],
		[
			"newer rules",
			"UPDATE state SET state = json_set(state, '$.versions.sim', 1000000)",
			"career-too-new",
		],
	])(
		"keeps the career and safety when restoring invalid %s",
		async (_, sql, code) => {
			const { core, game, id } = newCareer();
			playFirstDay(game);
			core.close();
			const copy = "month-2026-01";
			copyCareer(id, copy);
			const db = new DatabaseSync(join(backupsOf(id), `${copy}.sqlite`));
			db.exec(sql);
			db.close();
			const safety = join(backupsOf(id), "safety.sqlite");
			const previous = newCareer();
			previous.core.close();
			copyFileSync(fileOf(previous.id), safety);
			const saved = readFileSync(safety);
			const before = readFileSync(fileOf(id));

			expect(
				await client(host()).library({ action: "restore", id, copy }),
			).toEqual({
				ok: false,
				error: { code, params: {} },
			});
			expect(readFileSync(fileOf(id)).equals(before)).toBe(true);
			expect(readFileSync(safety).equals(saved)).toBe(true);
		},
	);

	it("lists the copies a career may restore, with their game date", async () => {
		const { core, id } = newCareer();
		core.close();
		copyCareer(id, "month-2026-01");
		expect(await client(host()).library({ action: "backups", id })).toEqual({
			ok: true,
			backups: [
				{
					copy: "month-2026-01",
					gameDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
					savedAt: expect.any(String),
				},
			],
		});
	});

	it("restores a copy of a career a session had open, which ends that session", async () => {
		const first = newCareer();
		first.core.close();
		copyCareer(first.id, "month-2026-01");
		const copied = readFileSync(
			join(backupsOf(first.id), "month-2026-01.sqlite"),
		);
		const core = host();
		const game = client(core);
		game.send("career.load", { id: first.id });
		const { day } = game.query("season.overview", {}) as { day: number };
		game.send("season.playDay", { day, maxSeries: 1 });
		const played = game.position();

		expect(
			await client(core).library({
				action: "restore",
				id: first.id,
				copy: "month-2026-01",
			}),
		).toEqual({ ok: true });
		expect(readFileSync(fileOf(first.id)).equals(copied)).toBe(true);
		// The session that had the career open no longer writes to it.
		expect(
			game.attempt("season.playDay", { day, maxSeries: 1 }, played),
		).toEqual({
			ok: false,
			error: { code: "unknown-session", params: { sessionId: game.sessionId } },
		});
		const reopened = client(core);
		reopened.send("career.load", { id: first.id });
		expect(reopened.position()).toBeLessThan(played);
		// The career it replaced is the safety copy, so the restore can be undone.
		expect(readdirSync(backupsOf(first.id)).sort()).toEqual([
			"month-2026-01.sqlite",
			"safety.sqlite",
		]);
	});

	it("refuses to restore or list the copies of an ironman career", async () => {
		const { core, id } = newCareer(host(), { name: "Hierro", ironman: true });
		core.close();
		copyCareer(id, "month-2026-01");
		const before = readFileSync(fileOf(id));
		const library = client(host()).library;
		const ironman = { ok: false, error: { code: "ironman", params: {} } };
		expect(await library({ action: "backups", id })).toEqual(ironman);
		expect(
			await library({ action: "restore", id, copy: "month-2026-01" }),
		).toEqual(ironman);
		expect(readFileSync(fileOf(id)).equals(before)).toBe(true);
	});

	it("restores the last copy of a damaged ironman career", async () => {
		const { core, id } = newCareer(host(), { name: "Hierro", ironman: true });
		core.close();
		copyCareer(id, "month-2026-01");
		writeFileSync(fileOf(id), "not a career any more");
		const library = client(host()).library;
		expect(
			await library({ action: "restore", id, copy: "month-2026-01" }),
		).toEqual({ ok: true });
		const game = client(host({ packaged: false }));
		expect(game.attempt("career.load", { id })).toMatchObject({ ok: true });
	});

	it("restores the copy made before a migration", async () => {
		const { core, id } = newCareer();
		core.close();
		copyCareer(id, "safety-migrate");
		expect(
			await client(host()).library({
				action: "restore",
				id,
				copy: "safety-migrate",
			}),
		).toEqual({ ok: true });
	});

	it("does not know a copy the career does not have", async () => {
		const { core, id } = newCareer();
		core.close();
		expect(
			await client(host()).library({ action: "restore", id, copy: "safety" }),
		).toEqual({ ok: false, error: { code: "unknown-backup", params: {} } });
	});
});
