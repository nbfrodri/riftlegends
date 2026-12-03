import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
	careerFolder,
	careerId,
	client,
	forge,
	playFirstDay,
} from "./career.fixtures";
import { MAX_MESSAGE_BYTES } from "./host";

// Plan 28, #805: the host's `library` operation, which lists and deletes the
// career files through the career library, and `career.create` and
// `career.load` going through it too. The renderer only names careers by id.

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

/** The career files: an open career in WAL also has its `-wal` and `-shm`. */
const careerFiles = () =>
	readdirSync(folder()).filter((name) => name.endsWith(".sqlite"));

describe("listing the careers through the host (L1)", () => {
	it("lists nothing before the first career", () => {
		expect(list()).toEqual({ ok: true, careers: [] });
	});

	it("lists each career with the name and ironman career.create gave it", () => {
		const core = host();
		const first = newCareer(core, { name: "Primera", ironman: false });
		const second = newCareer(core, { name: "Segunda", ironman: true });
		const listed = list(core);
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
});

describe("deleting a career through the host (B6)", () => {
	it("deletes a closed career and nothing else", () => {
		const kept = newCareer().id;
		const { core, id } = newCareer();
		core.close();
		expect(client(host()).library({ action: "remove", id })).toEqual({
			ok: true,
		});
		expect(careerFiles()).toEqual([`${kept}.sqlite`]);
		expect(client(host()).library({ action: "remove", id })).toEqual({
			ok: false,
			error: { code: "unknown-career", params: { id } },
		});
	});

	it("does not delete a career a session has open", () => {
		const { core, id } = newCareer();
		expect(client(core).library({ action: "remove", id })).toEqual({
			ok: false,
			error: { code: "career-busy", params: {} },
		});
		expect(careerFiles()).toEqual([`${id}.sqlite`]);
	});
});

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
	const raw = (body: unknown) =>
		host().receive({ id: 1, op: "library", body }).result;

	it.each([
		["a body that is not text", { action: "list" }],
		["a number", 7],
		["text that is not JSON", "{action: list"],
		["a body over the size limit", `"${"x".repeat(MAX_MESSAGE_BYTES)}"`],
	])("rejects %s", (_case, body) => {
		expect(raw(body)).toEqual({
			ok: false,
			error: { code: "invalid-command", params: { path: "body" } },
		});
	});

	it.each([
		["an unknown action", { action: "restore", id: "x" }, "action"],
		["a path to export to", { action: "list", path: "/tmp/x" }, ""],
		["a parent folder as the id", { action: "remove", id: "../x" }, "id"],
		["a path as the id", { action: "remove", id: "careers/x" }, "id"],
		["a Windows path as the id", { action: "remove", id: "a\\b" }, "id"],
		["a number as the id", { action: "remove", id: 7 }, "id"],
		["SQL as the id", { action: "remove", id: "x'; DROP TABLE meta" }, "id"],
	])("rejects %s without touching the folder", (_case, request, path) => {
		const { id } = newCareer();
		const before = readdirSync(folder());
		expect(client(host()).library(request)).toEqual({
			ok: false,
			error: { code: "invalid-command", params: { path } },
		});
		expect(readdirSync(folder())).toEqual(before);
		expect(readdirSync(folder())).toContain(`${id}.sqlite`);
	});
});
