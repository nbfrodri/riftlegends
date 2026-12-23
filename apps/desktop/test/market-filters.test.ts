import { describe, expect, test } from "vitest";
import type { DatabasePlayer } from "../src/renderer/database/database-filters";
import {
	activeFilterKeys,
	clearFilter,
	EMPTY_FILTERS,
	filterPlayers,
	isPresetOn,
	type MarketFilters,
	PRESETS,
	togglePreset,
} from "../src/renderer/market-filters";
import { watchedReads } from "./watched-reads";

// The market filters over the players of the content (#719). Outside a career
// the game date is 18 Jun 2027.

const player = (handle: string, patch: Partial<DatabasePlayer> = {}) =>
	({
		id: handle,
		handle,
		role: "mid",
		team: "T1",
		teamName: "T1",
		league: "LCK",
		level: 70,
		sub: false,
		attributes: {},
		pool: [],
		positions: [{ role: patch.role ?? "mid", mastery: 100 }],
		...patch,
	}) as DatabasePlayer;

const genG = { team: "Gen.G", teamName: "Gen.G" };
const players: readonly DatabasePlayer[] = [
	player("Faker", { birthDate: "1996-05-07", level: 82 }),
	player("Oner", { role: "jungle", birthDate: "2002-12-24", level: 79 }),
	player("Chovy", { ...genG, birthDate: "2001-03-03", level: 85 }),
	player("Rookie", { ...genG, birthDate: "2007", level: 61 }),
	player("Nobody", { role: "support", level: 66 }),
];

const names = (list: readonly DatabasePlayer[]) => list.map((p) => p.handle);
const where = (filters: Partial<MarketFilters>) =>
	filterPlayers(players, { ...EMPTY_FILTERS, ...filters });

describe("filterPlayers", () => {
	test("keeps every player with no filter", () => {
		expect(where({})).toBe(players);
	});

	test("keeps the chosen roles", () => {
		expect(names(where({ roles: ["jungle", "support"] }))).toEqual([
			"Oner",
			"Nobody",
		]);
	});

	test("adds who has mastery 60 or more in a chosen role, only with the option (plan 50, U3)", () => {
		const caps = player("Caps", {
			positions: [
				{ role: "mid", mastery: 100 },
				{ role: "bot", mastery: 64 },
			],
		});
		const adcs = (secondaryRoles: boolean) =>
			filterPlayers([...players, caps], {
				...EMPTY_FILTERS,
				roles: ["bot"],
				secondaryRoles,
			});
		expect(adcs(false)).toEqual([]);
		expect(adcs(true)).toEqual([caps]);
	});

	test("keeps one team by its id", () => {
		expect(names(where({ team: "Gen.G" }))).toEqual(["Chovy", "Rookie"]);
	});

	test("keeps one league", () => {
		const lec = player("Caps", { team: "G2", teamName: "G2", league: "LEC" });
		expect(
			names(
				filterPlayers([...players, lec], { ...EMPTY_FILTERS, league: "LEC" }),
			),
		).toEqual(["Caps"]);
	});

	test("age (on the game date) and rating ranges include both ends", () => {
		expect(names(where({ age: { min: 24, max: 26 } }))).toEqual([
			"Oner",
			"Chovy",
		]);
		expect(names(where({ rating: { min: 85 } }))).toEqual(["Chovy"]);
		expect(names(where({ rating: { max: 61 } }))).toEqual(["Rookie"]);
	});

	test("K3: in a career, ages are on the career's date", () => {
		// Oner turns 25 on 24 Dec; on 18 Jun 2026 he is 23.
		const filters = { ...EMPTY_FILTERS, age: { max: 23 } };
		expect(names(filterPlayers(players, filters))).toEqual(["Rookie"]);
		expect(names(filterPlayers(players, filters, "2026-06-18"))).toEqual([
			"Oner",
			"Rookie",
		]);
	});

	test("an age filter leaves out the players whose age is unknown", () => {
		expect(names(where({ age: { max: 40 } }))).not.toContain("Nobody");
		expect(names(where({ rating: { min: 60 } }))).toContain("Nobody");
	});

	test("combines filters", () => {
		expect(
			names(where({ roles: ["mid"], team: "Gen.G", age: { max: 21 } })),
		).toEqual(["Rookie"]);
	});

	test("filters 5,000 players in one pass, reading each field once", () => {
		const many = Array.from({ length: 5000 }, (_, index) => ({
			...(players[index % players.length] as DatabasePlayer),
			id: `p${index}`,
		}));
		const filters: MarketFilters = {
			roles: ["mid", "jungle"],
			secondaryRoles: true,
			age: { min: 18, max: 30 },
			league: "LCK",
			rating: { min: 60 },
			team: "T1",
		};
		// The work, not the time (#1206): each player once, in order, and no
		// field (the birth date the age comes from included) read twice. The
		// time, under a frame, is in filters.bench.test.ts.
		const watch = watchedReads(many);
		filterPlayers(watch.items, filters);
		expect(watch.visits()).toEqual(many.map((_, index) => index));
		expect(watch.mostReadsOfOneField()).toBe(1);
	});
});

describe("active filters", () => {
	test("cover only what the content brings: no form, contract or salary", () => {
		expect(Object.keys(EMPTY_FILTERS)).toEqual([
			"roles",
			"secondaryRoles",
			"age",
			"rating",
			"league",
			"team",
		]);
	});

	test("lists only the filters in use, in a stable order", () => {
		expect(activeFilterKeys(EMPTY_FILTERS)).toEqual([]);
		expect(
			activeFilterKeys({
				...EMPTY_FILTERS,
				team: "T1",
				roles: ["mid"],
				age: { min: 20 },
			}),
		).toEqual(["roles", "age", "team"]);
	});

	test("clearing one filter leaves the others", () => {
		const filters: MarketFilters = {
			...EMPTY_FILTERS,
			team: "T1",
			rating: { min: 70, max: 80 },
		};
		expect(clearFilter(filters, "rating")).toEqual({
			...EMPTY_FILTERS,
			team: "T1",
		});
	});
});

describe("presets", () => {
	test("are only the ones the content can answer", () => {
		expect(PRESETS).toEqual(["young", "top"]);
	});

	test.each([
		["young", { age: { max: 21 } }],
		["top", { rating: { min: 80 } }],
	] as const)("%s sets its underlying filter", (preset, patch) => {
		const on = togglePreset(EMPTY_FILTERS, preset);
		expect(on).toEqual({ ...EMPTY_FILTERS, ...patch });
		expect(isPresetOn(on, preset)).toBe(true);
		expect(isPresetOn(EMPTY_FILTERS, preset)).toBe(false);
	});

	test("presets combine, keep the other end of a range, and a second click removes one", () => {
		let filters: MarketFilters = { ...EMPTY_FILTERS, age: { min: 19 } };
		filters = togglePreset(filters, "young");
		filters = togglePreset(filters, "top");
		expect(filters.age).toEqual({ min: 19, max: 21 });
		expect(filters.rating).toEqual({ min: 80 });
		filters = togglePreset(filters, "young");
		expect(filters.age).toEqual({ min: 19 });
		expect(isPresetOn(filters, "young")).toBe(false);
		expect(isPresetOn(filters, "top")).toBe(true);
	});

	test("a preset is off once its section no longer matches it", () => {
		const filters = togglePreset(EMPTY_FILTERS, "young");
		expect(isPresetOn({ ...filters, age: { max: 22 } }, "young")).toBe(false);
	});
});
