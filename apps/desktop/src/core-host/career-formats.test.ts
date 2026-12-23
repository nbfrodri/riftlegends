import { copyFileSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SCHEMA_VERSION } from "@rift-legends/persistence";
import { describe, expect, it } from "vitest";
import {
	careerFolder,
	client,
	drafting,
	forge,
	player,
} from "./career.fixtures";

// #968: the career file of every schema a release wrote, kept frozen in
// `packages/persistence/test/fixtures`, is opened by this build, which
// migrates it, plays on from where it was, saves, and opens it again as it
// was left. v1 is a toy file with no season, so it is not played.

const fixtures = join(
	import.meta.dirname,
	"../../../../packages/persistence/test/fixtures",
);
const frozen = readdirSync(fixtures)
	.filter((name) => /^schema-v([2-9]|\d{2,})\.sql$/.test(name))
	.sort();

const { folder, host } = careerFolder();

/** Writes the frozen career to the folder, as the release that saved it did. */
function place(name: string) {
	const loose = new DatabaseSync(join(folder(), "loose.sqlite"));
	loose.exec("PRAGMA synchronous = OFF");
	loose.exec(readSql(name));
	const { state } = loose.prepare("SELECT state FROM state").get() as {
		state: string;
	};
	loose.close();
	const { id } = JSON.parse(state) as { id: string };
	copyFileSync(join(folder(), "loose.sqlite"), join(folder(), `${id}.sqlite`));
	return id;
}

const readSql = (name: string) => readFileSync(join(fixtures, name), "utf8");

const rows = (id: string, sql: string) => {
	const db = new DatabaseSync(join(folder(), `${id}.sqlite`), {
		readOnly: true,
	});
	try {
		return JSON.parse(JSON.stringify(db.prepare(sql).all()));
	} finally {
		db.close();
	}
};

const savedState = (id: string) =>
	JSON.parse(rows(id, "SELECT state FROM state")[0].state);

/** The AI managers of the career's saved state. */
const savedManagers = (id: string): { team: string | null }[] =>
	savedState(id).managers;

/** The contracts of the career's saved state. */
const savedContracts = (id: string): { player?: string; buyout?: number }[] =>
	savedState(id).contracts;

/** The players of the career's content copy. */
const savedPlayers = (id: string): { id: string }[] =>
	JSON.parse(rows(id, "SELECT json FROM content")[0].json).content.players;

describe("the careers of every earlier format (#968)", () => {
	it("keeps a frozen career from v2 to the version before this one", () => {
		for (let version = 2; version < SCHEMA_VERSION; version++)
			expect(frozen).toContain(`schema-v${version}.sql`);
	});

	it.each(frozen)("%s loads, plays on and reopens as it was left", (name) => {
		const id = place(name);
		const before = rows(id, "SELECT position, type, fact FROM facts");
		const saved = rows(id, "SELECT position FROM state")[0].position;
		const players = savedPlayers(id);

		const first = client(host({ packaged: false }));
		const loaded = first.attempt("career.load", { id });
		expect(loaded.ok).toBe(true);

		// Plays the user's series if it is open, then some days of the season.
		const play = player(forge.team);
		for (let step = 0; drafting(first); step++) {
			if (step > 200) throw new Error("The user's series never ended");
			play.step(first);
		}
		const day = () =>
			(first.query("season.overview", {}) as { day: number | null }).day;
		const from = day();
		for (let step = 0; day() === from; step++) {
			if (step > 400) throw new Error("The season never moved to the next day");
			play.step(first);
		}
		expect(first.position()).toBeGreaterThan(saved);
		const position = first.position();
		const overview = first.query("season.overview", {});
		// No earlier build wrote budgets: they are worked out on open (#1612).
		const finances = first.query("career.finances", {});
		expect(finances).toMatchObject({ wageCap: { value: expect.any(Number) } });
		const { wages } = finances as { wages: { value: number } };
		expect(wages.value).toBeGreaterThan(0);

		// What an earlier build wrote is not rewritten, only added to.
		expect(
			rows(id, "SELECT position, type, fact FROM facts").slice(
				0,
				before.length,
			),
		).toEqual(before);
		expect(rows(id, "SELECT schema_version FROM meta")).toEqual([
			{ schema_version: SCHEMA_VERSION },
		]);

		// The AI managers of its seed, one per AI club (plan 52, #1758).
		const managers = savedManagers(id);
		expect(managers.length).toBeGreaterThan(0);
		expect(managers.map(({ team }) => team)).not.toContain(forge.team);

		// A contract for each of its players, with its buyout (#1613).
		const contracts = savedContracts(id);
		expect(contracts.map(({ player }) => player)).toEqual(
			players.map((player) => player.id),
		);
		for (const { buyout } of contracts) expect(buyout).toBeGreaterThan(0);

		// Reopened by another core, it is where the first one left it.
		const again = client(host({ packaged: false }));
		const reloaded = again.attempt("career.load", { id });
		expect(reloaded).toMatchObject({ ok: true, position });
		expect(again.query("season.overview", {})).toEqual(overview);
		expect(again.query("career.finances", {})).toEqual(finances);
		play.step(again);
		expect(again.position()).toBeGreaterThan(position);
		expect(savedManagers(id)).toEqual(managers);
		expect(savedContracts(id)).toEqual(contracts);
		// v16 gains personalities in memory only, even after both saves (#1614).
		if (name === "schema-v16.sql") expect(savedPlayers(id)).toEqual(players);
	});
});

describe("an ironman career of an earlier format (#1549)", () => {
	it("keeps its copies closed: an older schema is not damage", async () => {
		const id = place(frozen.at(-1) ?? "");
		const path = join(folder(), `${id}.sqlite`);
		const ironman = new DatabaseSync(path);
		ironman.exec("UPDATE meta SET ironman = 1");
		ironman.close();
		const backups = join(folder(), "backups", id);
		mkdirSync(backups, { recursive: true });
		copyFileSync(path, join(backups, "month-2026-01.sqlite"));
		const before = readFileSync(path);
		const refused = { ok: false, error: { code: "ironman", params: {} } };

		const library = client(host({ packaged: false })).library;
		expect(await library({ action: "backups", id })).toEqual(refused);
		expect(
			await library({ action: "restore", id, copy: "month-2026-01" }),
		).toEqual(refused);
		expect(readFileSync(path).equals(before)).toBe(true);
	});
});
