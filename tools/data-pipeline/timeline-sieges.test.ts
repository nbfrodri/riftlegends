import { expect, test } from "vitest";
import { emptyPlayers } from "./timeline-players.ts";
import { sieges } from "./timeline-sieges.ts";
import type { GameDigest } from "./timelines.ts";

const game = (fields: Partial<GameDigest> = {}): GameDigest => ({
	end: 2000,
	winner: 100,
	deaths: [],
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
	...fields,
});

test("a siege is the plates of one tower 30 s or less apart from 15:00 that leave it up, by phase over the seconds a lane stood with a tower (E3)", () => {
	const result = sieges([
		game({
			end: 2000,
			// Red's top: outer, inner and base towers fall; its lane stands
			// with a tower until 24:10.
			turrets: [
				[1300, 200, "top", 1],
				[1400, 200, "top", 2],
				[1450, 200, "top", 3],
			],
			plates: [
				// Before 15:00: the lanes', not a siege (#2028).
				["bot", 100, 700],
				["bot", 100, 880],
				// Two plates 10 s apart, then one 35 s later: two sieges.
				["top", 100, 1000],
				["top", 100, 1010],
				["top", 100, 1045],
				// The last plate falls with the tower: the tower's, not a siege.
				["top", 100, 1290],
				["top", 100, 1300],
				// One plate before the baron, which red takes: a poke it won.
				["mid", 200, 1600],
				// Five plates, then a dragon too late for a poke.
				["bot", 100, 1700],
				["bot", 100, 1705],
				["bot", 100, 1710],
				["bot", 100, 1720],
				["bot", 100, 1725],
			],
			objectives: [
				[1650, "baron", 200],
				[1900, "dragon", 200],
			],
		}),
	]);
	expect(result).toEqual({
		// From 15:00, 20:00, 25:00, 30:00 and 35:00.
		rate: [
			[2, 6 * 300],
			[0, 5 * 300 + 250],
			[2, 5 * 300],
			[0, 5 * 200],
			[0, 0],
		],
		// One, two, three and four or more plates.
		plates: [2, 1, 0, 1],
		pokes: [1, 1],
	});
});

test("a tower falling between two plates splits them, and a poke needs the pit next to its lane (E3)", () => {
	const result = sieges([
		game({
			end: 1500,
			turrets: [[1210, 200, "bot", 1]],
			plates: [
				// The outer tower falls with its last plate at 20:10; the next
				// plate, 5 s later, is the inner tower's own siege.
				["bot", 100, 1205],
				["bot", 100, 1210],
				["bot", 100, 1215],
				// A top siege before a dragon: the dragon pit is not next to top.
				["top", 100, 1300],
			],
			objectives: [[1320, "dragon", 100]],
		}),
	]);
	expect(result.plates).toEqual([2, 0, 0, 0]);
	expect(result.pokes).toEqual([0, 0]);
	expect(result.rate[1]).toEqual([2, 6 * 300]);
});
