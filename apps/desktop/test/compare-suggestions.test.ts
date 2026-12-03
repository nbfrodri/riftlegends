import {
	type ContentDatabase,
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
} from "@rift-legends/contracts";
import { describe, expect, test } from "vitest";
import {
	compareSuggestions,
	roleReferences,
} from "../src/renderer/database/compare-suggestions";
import type { DatabasePlayer } from "../src/renderer/database/database-filters";

type Fields = Pick<DatabasePlayer, "id" | "role" | "level" | "team"> & {
	league?: string;
	region?: string;
};
const player = ({ league, region, ...fields }: Fields) =>
	({
		handle: fields.id,
		teamName: fields.team,
		...(league && { league }),
		...(region && { region }),
		...fields,
	}) as DatabasePlayer;

const me = player({
	id: "me",
	role: "mid",
	level: 80,
	team: "t1",
	league: "LCK",
});
const players = [
	me,
	player({ id: "a", role: "mid", level: 81, team: "geng", league: "LCK" }),
	player({ id: "b", role: "mid", level: 79, team: "hle", league: "LCK" }),
	// Same gap as "b" (1), so the id decides: "b" before "c".
	player({ id: "c", role: "mid", level: 81, team: "g2", league: "LEC" }),
	player({ id: "d", role: "mid", level: 76, team: "fnc", league: "LEC" }),
	player({ id: "e", role: "mid", level: 90, team: "blg", league: "LPL" }),
	player({ id: "f", role: "mid", level: 95, team: "tes", league: "LPL" }),
	player({ id: "g", role: "mid", level: 60, team: "kt", league: "LCK" }),
	// The same team: not a rival.
	player({ id: "h", role: "mid", level: 70, team: "t1", league: "LCK" }),
	// Another role: never suggested.
	player({ id: "x", role: "top", level: 80, team: "geng", league: "LCK" }),
];
const ids = (list: readonly DatabasePlayer[]) => list.map((p) => p.id);

describe("players to compare with (#858)", () => {
	test("similar level: the 5 of the role closest in level, ties by id", () => {
		// "e" and "h" are both 10 away: the id decides.
		expect(ids(compareSuggestions(me, players).similar)).toEqual([
			"a",
			"b",
			"c",
			"d",
			"e",
		]);
	});

	test("rivals: the role in the other teams of the league, by level then id", () => {
		expect(ids(compareSuggestions(me, players).rivals)).toEqual([
			"a",
			"b",
			"g",
		]);
	});

	test("best: the top 5 of the role in the world, ties by id", () => {
		expect(ids(compareSuggestions(me, players).best)).toEqual([
			"f",
			"e",
			"a",
			"c",
			"b",
		]);
	});

	test("a player without a league has no rivals", () => {
		const free = player({ id: "free", role: "mid", level: 80, team: "none" });
		expect(compareSuggestions(free, [...players, free]).rivals).toEqual([]);
	});

	test("never suggests the player, whatever the order of the list", () => {
		const shuffled = [...players].reverse();
		const result = compareSuggestions(me, shuffled);
		expect(result).toEqual(compareSuggestions(me, players));
		for (const list of Object.values(result))
			expect(ids(list)).not.toContain("me");
	});
});

describe("role averages to compare with (#865)", () => {
	const flat = (value: number) =>
		Object.fromEntries(PLAYER_ATTRIBUTES.map((key) => [key, value])) as Record<
			PlayerAttribute,
			number
		>;
	type Average = ContentDatabase["averages"][number];
	const average = (
		role: Average["role"],
		reference: Average["reference"],
		group: string | undefined,
		value: number,
	): Average => ({
		role,
		reference,
		...(group && { group }),
		attributes: flat(value),
	});
	const averages = [
		average("top", "league", "LCK", 10),
		average("top", "world", undefined, 11),
		average("mid", "league", "LCK", 20),
		average("mid", "league", "LEC", 21),
		average("mid", "region", "LCK", 22),
		average("mid", "region", "LEC", 23),
		average("mid", "world", undefined, 24),
		average("mid", "starters", undefined, 25),
	];
	const faker = player({
		id: "faker",
		role: "mid",
		level: 90,
		team: "t1",
		league: "LCK",
		region: "LCK",
	});

	// A mid of a second division in Faker's region.
	const academy = player({
		id: "academy",
		role: "mid",
		level: 60,
		team: "t1a",
		league: "LCK CL",
		region: "LCK",
	});
	const lck = player({
		id: "chovy",
		role: "mid",
		level: 88,
		team: "geng",
		league: "LCK",
		region: "LCK",
	});
	const references = (who: DatabasePlayer, everyone: DatabasePlayer[]) =>
		roleReferences(who, averages, everyone).map(({ reference }) => reference);

	test("the player's league, region, world and starters, for their role", () => {
		expect(
			roleReferences(faker, averages, [faker, lck, academy]).map(
				({ reference, group, attributes }) => [
					reference,
					group,
					attributes.lanes,
				],
			),
		).toEqual([
			["league", "LCK", 20],
			["region", "LCK", 22],
			["world", undefined, 24],
			["starters", undefined, 25],
		]);
	});

	test("a player without a league has no league or region average", () => {
		const free = player({ id: "free", role: "mid", level: 70, team: "none" });
		expect(references(free, [faker, free])).toEqual(["world", "starters"]);
	});

	test("the region only when players of the role in it play in another league", () => {
		// Only the player's league in the region: the same as the league average.
		expect(references(faker, [faker, lck])).toEqual([
			"league",
			"world",
			"starters",
		]);
		// Another role in a second division does not count.
		const top = player({ ...academy, id: "zeus-a", role: "top" });
		expect(references(faker, [faker, lck, top])).not.toContain("region");
		expect(references(faker, [faker, lck, academy])).toContain("region");
		// From the second division, the top league counts too.
		expect(references(academy, [faker, academy])).toContain("region");
	});
});
