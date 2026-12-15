import { expect, test } from "vitest";
import {
	type ChampionPick,
	type GamePicks,
	melee,
	mobility,
	mobilityPicksOf,
} from "./timeline-mobility.ts";
import { emptyPlayers } from "./timeline-players.ts";
import { turretPosition } from "./timeline-zones.ts";
import type { GameDigest, Kill } from "./timelines.ts";

const game = (kills: Kill[], fields: Partial<GameDigest> = {}): GameDigest => ({
	end: 2000,
	winner: 100,
	deaths: kills
		.map(([second, victim]): [number, number] => [second, victim])
		.sort((a, b) => a[0] - b[0]),
	kills,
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

const TOP = [1000, 8000] as const;

const kill = (
	[second, victim, killer, assists]: [number, number, number, number[]],
	[x, y]: readonly [number, number],
): Kill => [second, victim, killer, assists, x, y, 0];

/** A kill at the outer tower of the victim's side in top. */
const underTop = (
	fields: [number, number, number, number[]],
	team: 100 | 200,
): Kill => kill(fields, turretPosition(team, "top", 1));

const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"] as const;

/**
 * Picks of one game in role order, every one ranged and of low mobility but
 * those `mobile` lists by participant.
 */
function picks(mobile: readonly number[], melee: readonly number[] = []) {
	const each = new Map<number, ChampionPick>();
	for (let pid = 1; pid <= 10; pid++)
		each.set(pid, {
			role: ROLE_ORDER[(pid - 1) % 5] as ChampionPick["role"],
			mobile: mobile.includes(pid),
			melee: melee.includes(pid),
		});
	return each as GamePicks;
}

// Participants 1-5 are blue's top, jungle, mid, bot and support; 6-10 red's.
test("the deaths of laners of mobility 7-10 against 0-6, per pick, in the gank kills before 14:00 and under their own standing tower, by role and range (#1548)", () => {
	const result = mobility(
		[
			// Blue's top is mobile in both games, red's is not.
			game([
				// 5:00: blue's jungler ganks red's top: a gank kill.
				kill([300, 6, 2, []], TOP),
			]),
			game([
				// Blue's top dies to red's jungler; red's top, twice to blue's.
				kill([300, 1, 7, []], TOP),
				kill([500, 6, 2, [1]], TOP),
				kill([700, 6, 1, [2]], TOP),
				// From 14:00 a kill in a lane is no gank kill.
				kill([900, 1, 7, []], TOP),
				// Under its own outer tower, the whole game: one each.
				underTop([1200, 1, 6, []], 100),
				underTop([1300, 6, 1, []], 200),
			]),
			// A game without picks counts for nothing.
			game([kill([300, 1, 7, []], TOP)]),
		],
		[picks([1]), picks([1]), undefined],
	);
	// Top: 1 gank death in 2 mobile picks against 3 in 2: 0.5 / 1.5.
	expect(result.gank).toBe(3333);
	// Under the tower: blue's top in game 2 (and the gank of game 2's first
	// kill is no tower kill): 1 in 2 against 1 in 2.
	expect(result.dive).toBe(10_000);
	expect(result.from).toBe(7);
	// The laners' picks by role, of mobility 0-6 and 7-10.
	expect(result.picks).toEqual({
		top: [2, 2],
		mid: [4, 0],
		bot: [4, 0],
		support: [4, 0],
	});
});

test("the deaths under the own tower split into the gank kills and the rest (#1548)", () => {
	const result = mobility(
		[
			game([
				// 5:00, under their outer towers: a gank kill on each top.
				underTop([300, 1, 7, []], 100),
				underTop([400, 6, 2, []], 200),
				// 20:00: red's top again, no gank kill.
				underTop([1200, 6, 1, []], 200),
			]),
			// Blue's mobile top dies twice under his tower from 20:00.
			game([underTop([1200, 1, 6, []], 100), underTop([1300, 1, 6, []], 100)]),
		],
		[picks([1]), picks([1])],
	);
	// Top: 3 in 2 mobile picks against 2 in 2; gank kills 1 against 1; the
	// rest 2 against 1.
	expect(result.dive).toBe(15_000);
	expect(result.towerGank).toBe(10_000);
	expect(result.towerOther).toBe(20_000);
});

test("a role and range with picks of only one mobility does not count, and each range of a role counts apart (#1548)", () => {
	const result = mobility(
		[
			game([
				// Red's melee ADC, the only melee one, dies in a gank: no pair.
				kill([300, 9, 2, []], [8000, 1000]),
				// Blue's mobile top dies in a gank; red's top does not.
				kill([400, 1, 7, []], TOP),
			]),
			game([kill([400, 6, 2, []], TOP), kill([450, 6, 2, []], TOP)]),
		],
		[picks([1], [9]), picks([1], [9])],
	);
	// Top: 1 in 2 mobile picks against 2 in 2 of the rest.
	expect(result.gank).toBe(5000);
});

test("the picks of a timeline game come from its scoreboard: the participant of each role by CS, its champion's mobility and whether it is melee (#1548)", () => {
	const lines = (team: string, champions: readonly string[]) =>
		ROLE_ORDER.map((role, i) => ({
			team,
			role,
			champion: champions[i],
			cs: 100 + i,
		}));
	const snapshots = [
		{
			games: [
				{
					id: "G1",
					teams: [
						{ id: "A", side: "blue" },
						{ id: "B", side: "red" },
					],
					lines: [
						...lines("A", ["Akali", "Lee", "Ahri", "Jinx", "Leona"]),
						...lines("B", ["Akali", "Lee", "Ahri", "Jinx", "Leona"]),
					],
				},
			],
		},
	];
	const champions = new Map([
		["Akali", { mobility: 10, melee: true }],
		["Lee", { mobility: 9, melee: true }],
		["Ahri", { mobility: 6, melee: false }],
		["Jinx", { mobility: 2, melee: false }],
		["Leona", { mobility: 3, melee: true }],
	]);
	const csEnd = [100, 101, 102, 103, 104, 100, 101, 102, 103, 104];
	const digest = game([], { players: { ...emptyPlayers(), csEnd } });
	const [found, missing] = mobilityPicksOf(
		[
			{ id: "G1", digest },
			{ id: "G2", digest },
		],
		snapshots as never,
		champions,
	);
	expect(missing).toBeUndefined();
	expect(found?.get(1)).toEqual({ role: "top", mobile: true, melee: true });
	expect(found?.get(3)).toEqual({ role: "mid", mobile: false, melee: false });
	expect(found?.get(10)).toEqual({
		role: "support",
		mobile: false,
		melee: true,
	});
	expect(found?.size).toBe(10);
});

test("the fight deaths of melee supports against ranged ones, per pick, by mobility (#1548)", () => {
	const fight = (second: number, victim: number, killer: number): Kill =>
		kill([second, victim, killer, []], [7400, 7400]);
	const result = melee(
		[
			game([
				// 20:00: a fight, blue's (melee) support and red's top die.
				fight(1200, 5, 6),
				fight(1205, 6, 3),
				// 25:00: red's (ranged) support dies alone: no fight.
				fight(1500, 10, 1),
			]),
			game([
				// 22:00: both supports die in one fight, and blue's again later.
				fight(1320, 5, 6),
				fight(1322, 10, 1),
				fight(1700, 5, 7),
				fight(1710, 4, 7),
			]),
			game([fight(1200, 5, 6), fight(1201, 10, 6)]),
		],
		[picks([], [5]), picks([], [5]), undefined],
	);
	// Melee: 3 fight deaths in 2 picks against 1 in 2.
	expect(result.fight).toBe(30_000);
	// The supports' picks: ranged, then melee.
	expect(result.picks).toEqual([2, 2]);
});
