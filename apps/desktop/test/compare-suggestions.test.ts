import { describe, expect, test } from "vitest";
import { compareSuggestions } from "../src/renderer/database/compare-suggestions";
import type { DatabasePlayer } from "../src/renderer/database/database-filters";

type Fields = Pick<DatabasePlayer, "id" | "role" | "level" | "team"> & {
	league?: string;
};
const player = ({ league, ...fields }: Fields) =>
	({
		handle: fields.id,
		teamName: fields.team,
		...(league && { league }),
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
