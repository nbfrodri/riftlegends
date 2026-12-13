import { expect, test } from "vitest";
import { dives } from "./timeline-dives.ts";
import { emptyPlayers } from "./timeline-players.ts";
import { turretPosition } from "./timeline-zones.ts";
import type { GameDigest, Kill, Lane, Team } from "./timelines.ts";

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

/** A kill at the outer tower of `team` in `lane`. */
const atTower = (
	[second, victim, killer, assists]: [number, number, number, number[]],
	team: Team,
	lane: Lane,
	turret: 0 | 1 = 0,
): Kill => {
	const [x, y] = turretPosition(team, lane, 1);
	return [second, victim, killer, assists, x, y, turret];
};

/** Games whose kills are `kills`, with their deaths. */
const withKills = (kills: Kill[], fields: Partial<GameDigest> = {}) =>
	game({
		kills,
		deaths: kills.map(([second, victim]) => [second, victim]),
		...fields,
	});

test("a dive play is the kills under a standing tower 15 s or less apart, without the attacker's jungler and alone in their moment, by phase over the seconds a lane stood with its outer or inner tower (E4)", () => {
	const result = dives([
		withKills(
			[
				// Blue's mid kills red's top at red's outer top tower: won.
				atTower([300, 6, 3, []], 200, "top"),
				// With blue's jungler: a gank under the tower, not a play.
				atTower([500, 8, 2, [3]], 200, "mid"),
				// Before 2:00: not counted.
				atTower([100, 9, 4, []], 200, "bot"),
				// Blue's ADC dives red's bot tower and dies to it: lost.
				atTower([900, 4, 9, []], 200, "bot", 1),
				// Both lose one: traded.
				atTower([1100, 10, 5, []], 200, "bot"),
				atTower([1105, 5, 9, []], 200, "bot", 1),
			],
			{
				end: 1500,
				// Red's top stands with a tower until its inner falls at 20:00.
				turrets: [
					[1000, 200, "top", 1],
					[1200, 200, "top", 2],
				],
			},
		),
	]);
	// From 2:00 to 14:00, six lanes of 720 s; from 14:00, five of 660 s and
	// red's top for 360 s.
	expect(result.rate).toEqual([
		[1, 6 * 720],
		[2, 5 * 660 + 360],
	]);
	expect(result.outcomes).toEqual([1, 1, 1]);
});

test("the kills off the dive plays count, by kind of play, those under the victim's own tower and those of the side that lost their moment with its outer or inner tower up (E4)", () => {
	const lane = (second: number, victim: number, killer: number): Kill => [
		second,
		victim,
		killer,
		[],
		1000,
		12_500,
		0,
	];
	const jungle = (second: number, victim: number, killer: number): Kill => [
		second,
		victim,
		killer,
		[],
		10_000,
		7000,
		0,
	];
	const result = dives([
		withKills(
			[
				// A gank under red's mid tower.
				atTower([500, 8, 2, [3]], 200, "mid"),
				// A lane kill away from the towers.
				lane(700, 6, 1),
				// An early fight in red's jungle: both lose one.
				jungle(800, 7, 2),
				jungle(805, 2, 7),
				// A hunt with blue's jungler under red's mid tower.
				atTower([1400, 8, 2, [3]], 200, "mid"),
				// A fight: blue's top dies under his tower, red's jungler in
				// red's jungle, then red's mid: red lost the moment.
				atTower([1600, 1, 6, []], 100, "top"),
				jungle(1605, 7, 2),
				jungle(1610, 8, 3),
			],
			{
				end: 2000,
				// Red's mid stands with no tower from 25:00.
				turrets: [
					[1450, 200, "mid", 1],
					[1500, 200, "mid", 2],
				],
			},
		),
	]);
	expect(result.under).toEqual({
		gank: [1, 1],
		lane: [0, 1],
		earlyFight: [0, 2],
		hunt: [1, 1],
		// Red lost the fight: its two deaths count; blue's top died under his
		// tower.
		fight: [1, 2],
	});
});
