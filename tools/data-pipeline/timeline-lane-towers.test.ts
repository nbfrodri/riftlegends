import { expect, test } from "vitest";
import {
	baseTurretChain,
	baseWithoutReach,
	bigFightInhibitors,
	innerTowersByReach,
	laneTowers,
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

test("from 20:00 the inner towers count apart with the reach of a push of their taker and without it, next to the outer ones with it (#1848)", () => {
	const none = [0, 0];
	expect(
		innerTowersByReach([
			game({
				end: 1700,
				turrets: [
					// Red's top outer falls at 18:20 and its inner at 21:40, with
					// blue's baron up; red's mid outer at 26:40, without it.
					[1100, 200, "top", 1],
					[1300, 200, "top", 2],
					[1600, 200, "mid", 1],
				],
				// Blue has the buff from 20:50 to 23:50, both included.
				objectives: [[1250, "baron", 100]],
			}),
		]),
	).toEqual({
		// Red's mid and bot stand with their outer tower.
		outerWithReach: [[0, 2 * 181], none, none, none],
		// Red's top from 20:50 until it falls, and from 20:00 before.
		withReach: [[1, 50], none, none, none],
		withoutReach: [[0, 50], [0, 100], none, none],
	});
});

test("a fight from 20:00 that kills 3 or more of a team counts by the lanes its rival had opened, and converts when the rival takes its first inhibitor within 60 s (#1848)", () => {
	const { fights, inhibitors } = bigFightInhibitors([
		game({
			end: 2400,
			// Blue opens red's top at 19:00 and red's mid at 23:20.
			turrets: [
				[1140, 200, "top", 2],
				[1400, 200, "mid", 2],
			],
			deaths: [
				// Before 20:00: no count.
				[1100, 6],
				[1105, 7],
				[1110, 8],
				// Three of red's at 21:40 with one lane open; blue takes no
				// inhibitor within 60 s.
				[1300, 6],
				[1310, 7],
				[1320, 8],
				// Two of red's and one of blue's: not big for either.
				[1500, 6],
				[1505, 1],
				[1510, 7],
				// Three of red's with two open: blue takes its first inhibitor
				// 30 s after the last one.
				[1600, 6],
				[1605, 7],
				[1610, 9],
				// After blue's first inhibitor: no count.
				[1800, 6],
				[1805, 7],
				[1810, 8],
			],
			objectives: [
				[1640, "inhibitor", 100],
				[1700, "inhibitor", 100],
			],
		}),
	]);
	expect(fights).toEqual([1, 1, 0]);
	expect(inhibitors).toEqual([0, 1, 0]);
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

test("a base turret counts the seconds it stands exposed from 20:00 while its taker lacks the reach of a push, up to that team's first inhibitor (#1848)", () => {
	const turrets: GameDigest["turrets"] = [
		// Blue opens red's top at 18:20, red's mid at 20:50.
		[1100, 200, "top", 2],
		[1250, 200, "mid", 2],
		// Red's top base turret falls with all of red up.
		[1300, 200, "top", 3],
	];
	const fell = game({ end: 1400, turrets });
	// Top from 20:00 to 21:40 and mid from 20:51 to the end.
	expect(baseWithoutReach([fell])).toEqual({
		turrets: 1,
		seconds: 1300 - 1200 + 1 + (1400 - 1251),
	});
	// The baron's buff is reach, and nothing counts from the first inhibitor on.
	expect(
		baseWithoutReach([
			{
				...fell,
				objectives: [
					[1290, "baron", 100],
					[1310, "inhibitor", 100],
				],
			},
		]),
	).toEqual({ turrets: 0, seconds: 1290 - 1200 + (1290 - 1251) });
});
