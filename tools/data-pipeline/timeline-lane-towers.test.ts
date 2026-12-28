import { expect, test } from "vitest";
import {
	baseTurretChain,
	laneTowers,
	outerWithoutReach,
} from "./timeline-lane-towers.ts";
import { emptyPlayers } from "./timeline-players.ts";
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

test("each outer and inner tower counts its fall and the seconds it stood exposed in each 5-minute span from 15:00, the last one open (#1478)", () => {
	const { outer, inner } = laneTowers([
		game({
			end: 2000,
			turrets: [
				// Red's top outer falls at 16:40: its inner stands exposed from
				// then and falls at 21:40.
				[1000, 200, "top", 1],
				[1300, 200, "top", 2],
				// A base tower is neither.
				[1500, 200, "top", 3],
				// Blue's mid outer falls at 26:40; its inner stands to the end.
				[1600, 100, "mid", 1],
			],
		}),
	]);
	// Six outer towers from 15:00 (900 s): four stand to the end (2000 s),
	// red's top falls at 1000 and blue's mid at 1600.
	expect(outer).toEqual([
		[1, 4 * 300 + 100 + 300],
		[0, 4 * 300 + 300],
		[1, 4 * 300 + 100],
		[0, 4 * 200],
		[0, 0],
	]);
	// Red's top inner stands exposed from 1000 to 1300, blue's mid from 1600
	// to the end.
	expect(inner).toEqual([
		[0, 200],
		[1, 100],
		[0, 200],
		[0, 200],
		[0, 0],
	]);
});

test("a base turret is followed when its taker takes an inhibitor within 15 s, each inhibitor following one turret, and counts apart in the 60 s after a fight its taker won (#1848)", () => {
	expect(
		baseTurretChain([
			game({
				deaths: [
					// Blue wins two for one, over at 24:20.
					[1450, 6],
					[1455, 1],
					[1460, 7],
					// An even trade at 28:10: nobody wins it.
					[1690, 2],
					[1690, 8],
				],
				turrets: [
					// Blue's two base turrets of red within 60 s of the fight: one
					// inhibitor 10 s after the first follows it only.
					[1500, 200, "top", 3],
					[1520, 200, "mid", 3],
					// 61 s after its last death it is alone.
					[1521, 200, "bot", 3],
					// Red's base turret of blue, followed 20 s later: too late.
					[1700, 100, "bot", 3],
				],
				objectives: [
					[1510, "inhibitor", 100],
					[1530, "inhibitor", 100],
					[1536, "inhibitor", 100],
					[1720, "inhibitor", 200],
				],
			}),
		]),
	).toEqual({ afterFight: [2, 2], alone: [1, 2] });
});

test("an outer tower counts from 15:00, by span, the seconds it stands before a rival without the numbers or the baron's buff, and its fall (#2005)", () => {
	const count = (fields: Partial<GameDigest>) =>
		outerWithoutReach([game({ end: 1600, ...fields })]);
	// The six of them, to the end: from 15:00, from 20:00 and from 25:00.
	expect(count({})).toEqual([
		[0, 6 * 300],
		[0, 6 * 300],
		[0, 6 * 101],
	]);
	// Red's top falls at 21:40 and no longer stands.
	const turrets: GameDigest["turrets"] = [[1300, 200, "top", 1]];
	expect(count({ turrets })).toEqual([
		[0, 6 * 300],
		[1, 5 * 300 + 101],
		[0, 5 * 101],
	]);
	// With the baron's buff its taker has reach: it counts neither.
	const objectives: GameDigest["objectives"] = [[1250, "baron", 100]];
	expect(count({ turrets, objectives })).toEqual([
		[0, 6 * 300],
		[0, 3 * 300 + 3 * 51 + 2 * 69],
		[0, 5 * 101],
	]);
	// With red's five down at the fall, so has it; their last second up counts.
	const deaths = [6, 7, 8, 9, 10].map((pid): [number, number] => [1290, pid]);
	const late = Array.from({ length: 10 }, () => Array(17).fill(60) as number[]);
	expect(count({ turrets, deaths, levels: late })[1]?.[0]).toBe(0);
});
