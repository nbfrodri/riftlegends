import { describe, expect, test } from "vitest";
import {
	activeDatabaseFilters,
	type DatabaseFilters,
	type DatabasePlayer,
	databasePlayers,
	EMPTY_DATABASE_FILTERS,
	filterDatabasePlayers,
	isDatabasePresetOn,
	toggleDatabasePreset,
} from "../src/renderer/database/database-filters";
import { realDatabase } from "./real-database";
import { watchedReads } from "./watched-reads";

const database = realDatabase();
const all = databasePlayers(database);
const where = (filters: Partial<DatabaseFilters>) =>
	filterDatabasePlayers(all, { ...EMPTY_DATABASE_FILTERS, ...filters });
const count = (keep: (p: DatabasePlayer) => boolean) => all.filter(keep).length;

describe("databasePlayers", () => {
	test("a free agent belongs to no league, region or starting lineup", () => {
		const players = databasePlayers({
			...database,
			players: database.players
				.slice(0, 1)
				.map((player) => ({ ...player, team: null, sub: false })),
		});
		expect(players[0]).not.toHaveProperty("league");
		expect(players[0]).not.toHaveProperty("region");
		expect(
			filterDatabasePlayers(players, {
				...EMPTY_DATABASE_FILTERS,
				status: "starter",
			}),
		).toEqual([]);
	});

	test("gives every player the name and league of their team", () => {
		expect(all).toHaveLength(database.players.length);
		const faker = all.find((p) => p.handle === "Faker");
		expect(faker).toMatchObject({ teamName: "T1", league: "LCK" });
	});
});

describe("filterDatabasePlayers", () => {
	test("keeps every player with no filter", () => {
		expect(where({})).toEqual(all);
		expect(activeDatabaseFilters(EMPTY_DATABASE_FILTERS)).toEqual([]);
	});

	test("keeps the chosen roles, rating range, league, team and nationality", () => {
		expect(where({ roles: ["mid"] })).toHaveLength(
			count((p) => p.role === "mid"),
		);
		expect(where({ rating: { min: 80 } })).toHaveLength(
			count((p) => p.level >= 80),
		);
		expect(where({ league: "LEC" })).toHaveLength(
			count((p) => p.league === "LEC"),
		);
		expect(where({ team: "T1" })).toHaveLength(count((p) => p.team === "T1"));
		expect(where({ nationality: "KR" })).toHaveLength(
			count((p) => p.nationality === "KR"),
		);
		expect(where({ status: "sub" })).toHaveLength(count((p) => p.sub));
	});

	test("adds who has mastery 60 or more in a chosen role, only with the option (plan 50, U3)", () => {
		const extra = where({ roles: ["mid"], secondaryRoles: true }).filter(
			(p) => p.role !== "mid",
		);
		expect(extra.map((p) => p.handle).sort()).toEqual([
			"Fudge",
			"Hiro02",
			"Kakkun",
		]);
		// On its own it filters nothing.
		expect(where({ secondaryRoles: true })).toEqual(all);
	});

	test("combines filters: a player passes every one in use", () => {
		const result = where({ roles: ["mid"], league: "LCK", status: "starter" });
		expect(result.length).toBeGreaterThan(0);
		for (const p of result)
			expect([p.role, p.league, p.sub]).toEqual(["mid", "LCK", false]);
		expect(
			activeDatabaseFilters({
				...EMPTY_DATABASE_FILTERS,
				roles: ["mid"],
				league: "LCK",
				status: "starter",
			}),
		).toEqual(["roles", "league", "status"]);
	});

	test("presets set a filter and a second click removes it", () => {
		let filters = toggleDatabasePreset(EMPTY_DATABASE_FILTERS, "top");
		expect(filters.rating).toEqual({ min: 80 });
		expect(isDatabasePresetOn(filters, "top")).toBe(true);
		filters = toggleDatabasePreset(filters, "starters");
		expect(filters.status).toBe("starter");
		filters = toggleDatabasePreset(filters, "top");
		expect(filters).toEqual({ ...EMPTY_DATABASE_FILTERS, status: "starter" });
	});

	test("filters the whole list in one pass, reading each field once", () => {
		// The work, not the time (#1206): each player once, in order, and no
		// field read twice. The time, under a frame (spike S2), is in
		// filters.bench.test.ts.
		const watch = watchedReads(all);
		filterDatabasePlayers(watch.items, {
			...EMPTY_DATABASE_FILTERS,
			roles: ["mid", "top"],
			secondaryRoles: true,
			rating: { min: 60 },
		});
		expect(watch.visits()).toEqual(all.map((_, index) => index));
		expect(watch.mostReadsOfOneField()).toBe(1);
	});
});
