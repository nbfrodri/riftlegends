import { expect, test } from "vitest";
import { fightScores, fightsBySpan } from "./timeline-fight-scores.ts";
import { emptyPlayers } from "./timeline-players.ts";
import type { GameDigest } from "./timelines.ts";

const game = (deaths: GameDigest["deaths"]): GameDigest => ({
	end: 2400,
	winner: 100,
	deaths,
	kills: [],
	grubs: [],
	turrets: [],
	levels: Array.from({ length: 10 }, () => []),
	objectives: [],
	gold14: null,
	plates: [],
	gold5: [],
	goldEnd: null,
	players: emptyPlayers(),
});

/** No fights: one row per deaths of the side that lost more, 1 to 5. */
const empty = () => [
	[0, 0],
	[0, 0, 0],
	[0, 0, 0, 0],
	[0, 0, 0, 0, 0],
	[0, 0, 0, 0, 0, 0],
];

test("the pros' fights of two or more deaths from 14:00, by the phase of their first death: to 25:00 and from 25:00 (#1471)", () => {
	const [mid, late] = fightScores([
		game([
			// Before 14:00: not counted.
			[800, 1],
			[805, 6],
			// 20:00: blue loses 2, red 1.
			[1200, 1],
			[1204, 2],
			[1210, 7],
			// 22:00: a lone death is not a fight.
			[1320, 3],
			// 24:55, going past 25:00: by its first death, in the mid game.
			[1495, 6],
			[1505, 7],
			// 30:00: red loses all five, blue one.
			[1800, 6],
			[1802, 7],
			[1804, 8],
			[1806, 9],
			[1808, 10],
			[1810, 4],
			// 35:00: an even trade.
			[2100, 5],
			[2101, 10],
		]),
	]);
	const midWant = empty();
	(midWant[1] as number[])[1] = 1;
	(midWant[1] as number[])[0] = 1;
	expect(mid).toEqual(midWant);
	const lateWant = empty();
	(lateWant[4] as number[])[1] = 1;
	(lateWant[0] as number[])[1] = 1;
	expect(late).toEqual(lateWant);
});

test("a side that lost more than five in one fight, a respawn inside it, is left out (#1471)", () => {
	const deaths: GameDigest["deaths"] = [6, 7, 8, 9, 10, 6].map((pid, i) => [
		1800 + i * 10,
		pid,
	]);
	const [mid, late] = fightScores([game(deaths)]);
	expect(mid).toEqual(empty());
	expect(late).toEqual(empty());
});

test("the pros' fights of two or more deaths and the seconds played from 14:00, 22:00 and 28:00 (#2005)", () => {
	const played = game([
		// Before 14:00: not counted.
		[830, 1],
		[835, 6],
		[840, 1],
		// 14:00 to 22:00: two, one past its end.
		[860, 2],
		[861, 7],
		[1315, 3],
		[1325, 8],
		// 23:00: a lone death is not a fight.
		[1380, 4],
		// 28:00, in its first second.
		[1680, 6],
		[1681, 1],
	]);
	expect(fightsBySpan([played])).toEqual([
		[2, 480],
		[0, 360],
		[1, 720],
	]);
	// A game that ends in a span only has its seconds to the end.
	expect(fightsBySpan([played, { ...played, end: 1600, deaths: [] }])).toEqual([
		[2, 960],
		[0, 640],
		[1, 720],
	]);
});
