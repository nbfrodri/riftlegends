import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { realProBaronsSchema } from "@rift-legends/contracts/real-pro-barons";
import { realProBaseSchema } from "@rift-legends/contracts/real-pro-base";
import { realProChampionsSchema } from "@rift-legends/contracts/real-pro-champions";
import { realProEarlySchema } from "@rift-legends/contracts/real-pro-early";
import { realProFightsSchema } from "@rift-legends/contracts/real-pro-fights";
import { realProGanksSchema } from "@rift-legends/contracts/real-pro-ganks";
import { realProGoldSchema } from "@rift-legends/contracts/real-pro-gold";
import { realProLeadsSchema } from "@rift-legends/contracts/real-pro-leads";
import { realProPlatesSchema } from "@rift-legends/contracts/real-pro-plates";
import { realProPlaysSchema } from "@rift-legends/contracts/real-pro-plays";
import { realProTowersSchema } from "@rift-legends/contracts/real-pro-towers";
import {
	type RealTimelines,
	realTimelinesSchema,
} from "@rift-legends/contracts/real-timelines";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Client, cacheFile, wikiUrl } from "./client.ts";
import { emptyDigest } from "./digest.fixtures.ts";
import {
	line,
	snapshot,
	game as snapshotGame,
} from "./player-team-content.fixtures.ts";
import { roleReference } from "./pro-stats.ts";
import { leagues } from "./scope.ts";
import { fullTeams } from "./timeline-full-teams.ts";
import { emptyPlayers } from "./timeline-players.ts";
import { deathSeconds } from "./timeline-stats.ts";
import {
	acquireTimelines,
	aggregate,
	digestTimeline,
	type GameDigest,
	proPlays,
	serializeTimelines,
	writeTimelines,
} from "./timelines.ts";

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "rift-timelines-"));
});
afterEach(async () => rm(dir, { recursive: true, force: true }));

// Death timer (LoL Wiki, "Death"): BRW + BRW x TIF, TIF in steps of 30 s.
test.each([
	[1, 5 * 60, 10],
	[1, 14 * 60 + 59, 10],
	[6, 14 * 60 + 59, 16],
	[6, 20 * 60, 17],
	[9, 14 * 60 + 59, 28],
	[9, 15 * 60 + 30, 29],
	[18, 30 * 60, 60],
	[18, 45 * 60, 64],
	[18, 55 * 60, 79],
	[18, 70 * 60, 79],
	// A tie in BRW x TIF (375 x 6.8 % = 25.5 tenths) rounds half to even
	// before adding the BRW, as the simulation does (#654).
	[12, 1351, 41],
	[12, 1380, 41],
])(
	"death seconds at level %i and second %i is %i",
	(level, second, seconds) => {
		expect(deathSeconds(level, second)).toBe(seconds);
	},
);

const ms = (seconds: number) => seconds * 1000;
const rawTimeline = {
	participants: [{ participantId: 1, puuid: "secret-player-id" }],
	frames: [
		{
			participantFrames: { "1": { championStats: { armor: 36 } } },
			events: [
				{ type: "ITEM_PURCHASED", itemId: 1, participantId: 1, timestamp: 0 },
				{ type: "LEVEL_UP", level: 2, participantId: 1, timestamp: ms(70) },
				{ type: "LEVEL_UP", level: 3, participantId: 6, timestamp: ms(130) },
			],
		},
		{
			events: [
				{
					type: "CHAMPION_KILL",
					victimId: 6,
					killerId: 1,
					assistingParticipantIds: [2],
					timestamp: ms(200),
					position: { x: 5846, y: 6396 },
					victimDamageDealt: [{ name: "Ashe" }],
					victimDamageReceived: [
						{ type: "OTHER", name: "Ahri", participantId: 1 },
						{ type: "TOWER", name: "Turret", participantId: 0 },
					],
				},
				// Executed by a minion, and without a position: a death, not a kill (#1394).
				{
					type: "CHAMPION_KILL",
					victimId: 7,
					killerId: 0,
					timestamp: ms(250),
					victimDamageReceived: [
						{ type: "MINION", name: "SRU_OrderMinionMelee" },
					],
				},
				{
					type: "ELITE_MONSTER_KILL",
					monsterType: "BARON_NASHOR",
					killerTeamId: 100,
					timestamp: ms(1200),
				},
				{
					type: "ELITE_MONSTER_KILL",
					monsterType: "HORDE",
					killerTeamId: 100,
					timestamp: ms(300),
				},
				// Grubs nobody took leave at 14:45 with the neutral team 300.
				{
					type: "ELITE_MONSTER_KILL",
					monsterType: "HORDE",
					killerTeamId: 300,
					timestamp: ms(885),
				},
				{
					type: "BUILDING_KILL",
					buildingType: "TOWER_BUILDING",
					laneType: "MID_LANE",
					towerType: "OUTER_TURRET",
					teamId: 200,
					timestamp: ms(900),
				},
				{
					type: "BUILDING_KILL",
					buildingType: "INHIBITOR_BUILDING",
					teamId: 100,
					timestamp: ms(1300),
				},
				{ type: "GAME_END", winningTeam: 100, timestamp: ms(1500) },
			],
		},
	],
};

test("a timeline is reduced to deaths, kills, level-ups, objectives and the end", () => {
	const digest = digestTimeline(rawTimeline);
	expect(digest).toEqual({
		end: 1500,
		winner: 100,
		deaths: [
			[200, 6],
			[250, 7],
		],
		// Second, victim, killer, assistants, position and whether a turret hit the victim.
		kills: [[200, 6, 1, [2], 5846, 6396, 1]],
		// Only the grubs a team took.
		grubs: [[300, 100]],
		// The turret's own team, its lane and tier.
		turrets: [[900, 200, "mid", 1]],
		levels: [[70], [], [], [], [], [130], [], [], [], []],
		objectives: [
			[900, "tower", 100],
			[1200, "baron", 100],
			// A destroyed building is credited to the other team.
			[1300, "inhibitor", 200],
		],
		// It ended after 14:00, but has no frame there.
		gold14: null,
		plates: [],
		// The timeline has no participant frames: no team gold.
		gold5: [],
		goldEnd: null,
		// Plan 42: no frame has a time.
		players: emptyPlayers(),
	});
	expect(JSON.stringify(digest)).not.toMatch(/secret|Ashe|Ahri|Turret|armor/);
});

/** Frames every minute up to `minutes`; participant `pid` has `gold(pid)`. */
const laneTimeline = (minutes: number, events: object[] = []) => ({
	frames: Array.from({ length: minutes + 1 }, (_, minute) => ({
		timestamp: ms(minute * 60) + 312,
		participantFrames: Object.fromEntries(
			Array.from({ length: 10 }, (_, index) => [
				String(index + 1),
				{ totalGold: 500 + minute * 300 + index * 10, currentGold: 7 },
			]),
		),
		events:
			minute === minutes
				? [
						...events,
						{ type: "GAME_END", winningTeam: 200, timestamp: ms(minute * 60) },
					]
				: [],
	})),
});

test("the digest keeps each participant's gold at 14:00 and the plates by lane, taker and second", () => {
	const digest = digestTimeline(
		laneTimeline(20, [
			{
				type: "TURRET_PLATE_DESTROYED",
				killerId: 4,
				laneType: "BOT_LANE",
				teamId: 200,
				timestamp: ms(230),
			},
			// A minion's plate (killer 0) still counts for the team.
			{
				type: "TURRET_PLATE_DESTROYED",
				killerId: 0,
				laneType: "TOP_LANE",
				teamId: 100,
				timestamp: ms(400),
			},
			{
				type: "TURRET_PLATE_DESTROYED",
				killerId: 8,
				laneType: "MID_LANE",
				teamId: 100,
				timestamp: ms(500),
			},
		]),
	);
	// The 14:00 frame: 500 + 14 x 300 + 10 per participant.
	expect(digest.gold14).toEqual(
		Array.from({ length: 10 }, (_, index) => 4700 + index * 10),
	);
	// The plate falls from the turret's team: the other team takes it.
	expect(digest.plates).toEqual([
		["bot", 100, 230],
		["top", 200, 400],
		["mid", 200, 500],
	]);
	expect(JSON.stringify(digest)).not.toMatch(/currentGold|killerId/);
});

test("the digest keeps each team's gold every 5 minutes and at the last frame", () => {
	const digest = digestTimeline(laneTimeline(23));
	// Team total: 5 x (500 + 300 x minute) plus 10 x (0 + ... + 4) for blue and 10 x (5 + ... + 9) for red.
	const team = (minute: number): [number, number] => [
		5 * (500 + minute * 300) + 100,
		5 * (500 + minute * 300) + 350,
	];
	expect(digest.gold5).toEqual([5, 10, 15, 20].map(team));
	// The last frame is the one of the end of the game.
	expect(digest.goldEnd).toEqual(team(23));
	expect(JSON.stringify(digest)).not.toMatch(/currentGold/);
});

test("a game shorter than five minutes has no 5-minute gold, a timeline without participant frames none at all", () => {
	expect(digestTimeline(laneTimeline(4)).gold5).toEqual([]);
	expect(digestTimeline(laneTimeline(4)).goldEnd).not.toBeNull();
	expect(digestTimeline(rawTimeline).goldEnd).toBeNull();
});

test("a game that ends before 14:00 has no gold at 14", () => {
	expect(digestTimeline(laneTimeline(13)).gold14).toBeNull();
});

test("a malformed timeline is rejected", () => {
	expect(() => digestTimeline({ frames: [] })).toThrow();
	expect(() => digestTimeline("nope")).toThrow();
});

const game = emptyDigest;
// Without level-ups everybody is level 1: a death lasts 10 s before 15:00.

test("K19 counts living players on each side when an objective falls", () => {
	const result = aggregate([
		// Blue takes the baron with red's jungler (7) dead: more alive.
		game({
			deaths: [[1190, 7]],
			objectives: [[1200, "baron", 100]],
		}),
		// Blue takes a tower with blue's top (1) dead: fewer alive.
		game({
			deaths: [[1195, 1]],
			objectives: [[1200, "tower", 100]],
		}),
		// The dead player already respawned: even numbers.
		game({
			deaths: [[1100, 7]],
			objectives: [[1200, "tower", 100]],
		}),
	]);
	expect(result.bands.k19.baron).toEqual({
		taken: 1,
		more: 1,
		fewer: 0,
		moreBp: 10000,
		fewerBp: 0,
	});
	expect(result.bands.k19.tower).toEqual({
		taken: 2,
		more: 0,
		fewer: 1,
		moreBp: 0,
		fewerBp: 5000,
	});
	expect(result.bands.k19.inhibitor.taken).toBe(0);
});

test("K20 measures conversion within 60 s by kill margin", () => {
	const red = (pid: number) => pid + 5;
	const games = [
		// One kill (margin 1) won by blue, tower 30 s later: converted.
		game({
			deaths: [[600, red(1)]],
			objectives: [[630, "tower", 100]],
		}),
		// Margin 1 again, but the objective is the loser's and too late.
		game({
			deaths: [[600, red(1)]],
			objectives: [
				[640, "tower", 200],
				[700, "dragon", 100],
			],
		}),
		// Kills 15 s apart are one fight: margin 3 (red loses 3, blue loses 0).
		game({
			deaths: [
				[900, red(1)],
				[912, red(2)],
				[925, red(3)],
			],
			objectives: [[940, "baron", 100]],
		}),
		// Even fight (one each): not counted.
		game({
			deaths: [
				[900, red(1)],
				[905, 2],
			],
			objectives: [[920, "tower", 100]],
		}),
	];
	expect(aggregate(games).bands.k20).toEqual([
		{ margin: "1", fights: 2, converted: 1, bp: 5000 },
		{ margin: "2", fights: 0, converted: 0, bp: 0 },
		{ margin: "3+", fights: 1, converted: 1, bp: 10000 },
	]);
	// The pro plays (#1396): of the converted fights, the seconds from the
	// last death to the winner's first objective (index 0 is 1 s): 30 s for
	// the margin 1, 15 s for the margin 3.
	const delays = (second?: number) =>
		Array.from({ length: 60 }, (_, i) => (i + 1 === second ? 1 : 0));
	expect(proPlays(games).conversionDelays).toEqual([
		delays(30),
		delays(),
		delays(15),
	]);
});

test("the pro trades: the winner's deaths by the loser's deaths in the fights from 14:00 (#1396)", () => {
	const red = (pid: number) => pid + 5;
	const games = [
		game({
			deaths: [
				// Before 14:00: not counted.
				[600, red(1)],
				[605, 1],
				// 15:00: red loses 2, blue 1.
				[900, red(1)],
				[904, 2],
				[910, red(3)],
				// 20:00: a lone death, 1–0.
				[1200, red(2)],
				// 25:00: an even fight, 1–1, counts as the loser losing 1 and the winner 1.
				[1500, 3],
				[1503, red(4)],
			],
		}),
	];
	// Row `k - 1` is the fights where the side that lost more lost `k`
	// (1 to 5), counted by the other side's deaths (0 to `k`).
	expect(proPlays(games).trades).toEqual([
		[1, 1],
		[0, 1, 0],
		[0, 0, 0, 0],
		[0, 0, 0, 0, 0],
		[0, 0, 0, 0, 0, 0],
	]);
});

test("the pro scores of the fights from 2:00 to 14:00 not all in a lane and without a gank kill, two or more deaths (K20, #1535)", () => {
	const red = (pid: number) => pid + 5;
	const plays = proPlays([
		game({
			deaths: [
				// Before 2:00: not counted.
				[60, 1],
				[62, red(1)],
				// 5:00, in the jungle: red loses 2, blue 1.
				[300, red(1)],
				[304, 2],
				[306, red(3)],
				// 8:00, all in the top lane: left to the lanes and ganks.
				[480, 1],
				[482, red(2)],
				// 10:00, a lone death: no fight.
				[600, red(4)],
				// 11:00, a gank kill in bot and a death in the jungle: left to
				// the ganks, which make their own trades (#1535).
				[660, red(4)],
				[663, 2],
				// 12:00, in the jungle: an even fight, 1–1.
				[720, 3],
				[721, red(5)],
				// 15:00: not counted.
				[900, red(1)],
				[903, red(2)],
			],
			kills: [
				[300, red(1), 2, [], 7000, 5000, 0],
				[304, 2, red(1), [], 7000, 5000, 0],
				[306, red(3), 2, [], 7000, 5000, 0],
				[480, 1, red(2), [], 1000, 8000, 0],
				[482, red(2), 1, [], 1000, 8100, 0],
				[660, red(4), 2, [], 8000, 1000, 0],
				[663, 2, red(2), [], 7000, 5000, 0],
				[720, 3, red(5), [], 7000, 5000, 0],
				[721, red(5), 3, [], 7000, 5000, 0],
			],
		}),
	]);
	// As `trades`: by the loser's deaths (1 to 5), counted by the winner's.
	expect(plays.earlyTrades).toEqual([
		[0, 1],
		[0, 1, 0],
		[0, 0, 0, 0],
		[0, 0, 0, 0, 0],
		[0, 0, 0, 0, 0, 0],
	]);
});

test("K21 measures late fights that end the game and deaths at the nexus", () => {
	const result = aggregate([
		// Minute 26: red loses four players and blue wins within 60 s.
		game({
			end: 1600,
			winner: 100,
			deaths: [
				[1560, 6],
				[1565, 7],
				[1570, 8],
				[1575, 9],
			],
		}),
		// Same fight, but the game goes on for ten more minutes.
		game({
			end: 2200,
			winner: 100,
			deaths: [
				[1560, 6],
				[1565, 7],
				[1570, 8],
				[1575, 9],
			],
		}),
		// Same fight before minute 25: not counted.
		game({
			end: 1400,
			winner: 100,
			deaths: [
				[1260, 6],
				[1265, 7],
				[1270, 8],
				[1275, 9],
			],
		}),
	]);
	expect(result.bands.k21.lateFights).toEqual({
		fights: 2,
		closed: 1,
		bp: 5000,
	});
});

test("K21 nexus: the loser has three or more players dead when the nexus falls", () => {
	const result = aggregate([
		game({
			end: 1800,
			winner: 100,
			deaths: [
				[1795, 6],
				[1796, 7],
				[1797, 8],
			],
		}),
		game({ end: 1800, winner: 100, deaths: [[1795, 6]] }),
	]);
	expect(result.bands.k21.nexus).toEqual({
		games: 2,
		threeOrMore: 1,
		bp: 5000,
	});
});

test("K38 counts the games where the winner has fewer players alive than the loser when the nexus falls", () => {
	const result = aggregate([
		// Blue wins 3 v 5: fewer alive.
		game({
			end: 1800,
			winner: 100,
			deaths: [
				[1795, 1],
				[1796, 2],
			],
		}),
		// Red wins 4 v 5 with blue untouched: fewer alive.
		game({ end: 1800, winner: 200, deaths: [[1795, 6]] }),
		// Four each: not fewer.
		game({
			end: 1800,
			winner: 100,
			deaths: [
				[1795, 1],
				[1796, 6],
			],
		}),
		// The winner's death has already timed out (10 s at level 1): 5 v 5.
		game({ end: 1800, winner: 100, deaths: [[1780, 1]] }),
	]);
	expect(result.bands.k38.games).toBe(4);
	expect(result.bands.k38.fewer).toEqual({ games: 2, bp: 5000 });
});

test("K38 reports the winner with three or fewer alive against four or more", () => {
	const dead = (...pids: number[]) =>
		pids.map((pid, index) => [1790 + index, pid] as [number, number]);
	const result = aggregate([
		// 3 v 4: counted.
		game({ end: 1800, winner: 100, deaths: dead(1, 2, 6) }),
		// 3 v 5: counted.
		game({ end: 1800, winner: 100, deaths: dead(1, 2) }),
		// 3 v 3: the loser is not at four.
		game({ end: 1800, winner: 100, deaths: dead(1, 2, 6, 7) }),
		// 4 v 5: the winner is not at three.
		game({ end: 1800, winner: 200, deaths: dead(6) }),
	]);
	expect(result.bands.k38.fewWinners).toEqual({ games: 2, bp: 5000 });
});

test("K38 reports the loser with all five alive and no death in the last minute", () => {
	const result = aggregate([
		// Nobody died: counted.
		game({ end: 1800, winner: 100 }),
		// The loser died 61 s before the end and is back: counted.
		game({ end: 1800, winner: 100, deaths: [[1739, 6]] }),
		// Back after 10 s, but the death was 60 s before the end: not counted.
		game({ end: 1800, winner: 100, deaths: [[1740, 6]] }),
		// A winner's death does not matter.
		game({ end: 1800, winner: 200, deaths: [[1790, 6]] }),
		// The loser is still dead.
		game({ end: 1800, winner: 200, deaths: [[1795, 1]] }),
	]);
	expect(result.bands.k38.untouchedLosers).toEqual({ games: 3, bp: 6000 });
});

test("K38 uses the simulation's death timer: a level 18 death at 30:00 lasts 60 s", () => {
	const levels = Array.from({ length: 10 }, (_, index) =>
		index === 0 ? Array.from({ length: 17 }, (_, level) => 60 + level) : [],
	);
	const result = aggregate([
		// Player 1 (level 18) died 59 s before the nexus fell: still dead.
		game({ end: 1859, winner: 100, levels, deaths: [[1800, 1]] }),
		// 60 s before: back in time.
		game({ end: 1860, winner: 100, levels, deaths: [[1800, 1]] }),
	]);
	expect(result.bands.k38.fewer).toEqual({ games: 1, bp: 5000 });
});

test("K22 gives percentiles of death time computed from the level at death", () => {
	// Level 1 before 15:00 (10 s); player 6 reaches level 6 at 300 s (16 s).
	const levels = Array.from({ length: 10 }, (_, index) =>
		index === 5 ? [60, 120, 180, 240, 300] : [],
	);
	const result = aggregate([
		game({
			levels,
			deaths: [
				[50, 7],
				[100, 7],
				[150, 7],
				[500, 6],
			],
		}),
	]);
	expect(result.bands.k22.deaths).toBe(4);
	expect(result.bands.k22.p50).toBe(10);
	expect(result.bands.k22.p90).toBe(16);
});

test("the level curve is the median level per role and minute in tenths", () => {
	const games = Array.from({ length: 40 }, (_, index) =>
		game({
			end: 600,
			// Both tops: level 2 at 30 s, level 3 at 90 s; level 4 after minute 2
			// only in half of the games.
			levels: Array.from({ length: 10 }, (_, pid) =>
				pid === 0 || pid === 5
					? index % 2
						? [30, 90, 110]
						: [30, 90, 200]
					: [60],
			),
		}),
	);
	const { levelCurve } = aggregate(games);
	// Minute 1: level 2; minute 2: 3 or 4 depending on the game -> median 3.5.
	expect(levelCurve.top.slice(0, 2)).toEqual([20, 35]);
	expect(levelCurve.jungle[0]).toBe(20);
	// Games last ten minutes, so the curve stops there.
	expect(levelCurve.top).toHaveLength(10);
	expect(levelCurve.support).toHaveLength(10);
});

test("the curve stops where fewer than 30 games are left", () => {
	const longer = Array.from({ length: 29 }, () => game({ end: 1260 }));
	const shorter = Array.from({ length: 10 }, () => game({ end: 900 }));
	const { levelCurve } = aggregate([...longer, ...shorter]);
	// Minutes 1-15: 39 games; minutes 16-21: 29 games, below the threshold.
	expect(levelCurve.top).toHaveLength(15);
});

test("K35 gives percentiles of the second of the first dragon and the first baron", () => {
	const games = [
		game({
			objectives: [
				[300, "tower", 100],
				[330, "dragon", 200],
				[700, "dragon", 100],
				[1250, "baron", 100],
				[1700, "baron", 200],
			],
		}),
		game({ objectives: [[420, "dragon", 100]] }),
		game({
			objectives: [
				[360, "dragon", 100],
				[1400, "baron", 200],
			],
		}),
		// No dragon and no baron: it only counts in the shares.
		game(),
	];
	const { k35 } = aggregate(games).bands;
	expect(k35.firstDragon).toEqual({ games: 3, p10: 330, p50: 360, p90: 420 });
	expect(k35.firstBaron).toEqual({
		games: 2,
		p10: 1250,
		p50: 1250,
		p90: 1400,
	});
});

test("K35 counts the games with a soul and infers the elder: a dragon after a soul", () => {
	const dragons = (...teams: (100 | 200)[]) =>
		game({
			objectives: teams.map(
				(team, index) =>
					[600 + index * 360, "dragon", team] as [number, "dragon", 100 | 200],
			),
		});
	const result = aggregate([
		// Blue reaches four (soul) and then takes the elder.
		dragons(100, 200, 100, 100, 200, 100, 100),
		// Three each: no soul, so no elder either.
		dragons(100, 200, 100, 200, 100, 200),
		// Soul without an elder.
		dragons(200, 200, 200, 200),
		dragons(100),
	]);
	expect(result.bands.k35.soul).toEqual({ games: 2, bp: 5000 });
	expect(result.bands.k35.elder).toEqual({ games: 1, bp: 2500 });
});

test("K35 measures how long each dragon is up before it falls, the first apart from the rest (#1197)", () => {
	// The packaged rules: the dragon spawns at 300 s and 300 s after each take.
	const result = aggregate([
		// Up 60 s, then 30 s and 90 s; the game ends before the next one.
		game({
			end: 1100,
			objectives: [
				[360, "dragon", 100],
				[690, "dragon", 200],
				[1080, "dragon", 100],
			],
		}),
		// Up 120 s; the next one is up from 720 s until the game ends at 900 s.
		game({ end: 900, objectives: [[420, "dragon", 200]] }),
		// No dragon in 400 s: the first one is up for 100 s and never falls.
		game({ end: 400 }),
		// Blue's soul at its fourth dragon: what comes after is the elder.
		game({
			objectives: [
				[300, "dragon", 100],
				[600, "dragon", 100],
				[900, "dragon", 100],
				[1200, "dragon", 100],
				[1800, "dragon", 100],
			],
		}),
	]);
	// First: 3 taken in 60 + 120 + 100 + 0 s up. Later: 5 taken in
	// 30 + 90 + 180 + 0 + 0 + 0 s up; the elder does not count.
	expect(result.bands.k35.dragonWait).toEqual({
		first: {
			taken: 3,
			converted: 0,
			upSeconds: 280,
			censored: { taken: 0, seconds: 0 },
			perMinuteBp: 4742,
		},
		later: {
			taken: 5,
			converted: 0,
			upSeconds: 300,
			censored: { taken: 0, seconds: 0 },
			perMinuteBp: 6321,
		},
	});
});

test("K35 dragon waits are zero without a dragon taken", () => {
	expect(aggregate([]).bands.k35.dragonWait).toEqual({
		first: {
			taken: 0,
			converted: 0,
			upSeconds: 0,
			censored: { taken: 0, seconds: 0 },
			perMinuteBp: 0,
		},
		later: {
			taken: 0,
			converted: 0,
			upSeconds: 0,
			censored: { taken: 0, seconds: 0 },
			perMinuteBp: 0,
		},
	});
});

// #1347: in the 60 s after a won fight an uncontested take cannot be told from
// a conversion, so neither its takes nor its seconds are in the chance. Blue is
// 1 to 5; the first dragon is up from 300 s.
describe("K35 leaves the 60 s after a won fight out of the dragon's chance (#1347)", () => {
	type Deaths = readonly (readonly [number, number])[];
	const firstOf = (setup: {
		deaths?: Deaths;
		take?: readonly [number, 100 | 200];
		end?: number;
	}) =>
		aggregate([
			game({
				end: setup.end ?? 900,
				deaths: (setup.deaths ?? []).map(([at, pid]) => [at, pid]),
				objectives: setup.take
					? [[setup.take[0], "dragon", setup.take[1]]]
					: [],
			}),
		]).bands.k35.dragonWait.first;

	test("the winner's take is converted and censored, with the seconds of the window", () => {
		expect(firstOf({ deaths: [[370, 6]], take: [400, 100] })).toEqual({
			taken: 1,
			converted: 1,
			upSeconds: 100,
			censored: { taken: 1, seconds: 30 },
			perMinuteBp: 0,
		});
	});

	test("the loser's take in the window is censored too, but not converted", () => {
		expect(firstOf({ deaths: [[370, 6]], take: [400, 200] })).toEqual({
			taken: 1,
			converted: 0,
			upSeconds: 100,
			censored: { taken: 1, seconds: 30 },
			perMinuteBp: 0,
		});
	});

	test("a take after the window counts, over the seconds outside it", () => {
		// 200 s up, 60 of them censored: 1 - exp(-60 / 140).
		expect(firstOf({ deaths: [[350, 6]], take: [500, 200] })).toEqual({
			taken: 1,
			converted: 0,
			upSeconds: 200,
			censored: { taken: 0, seconds: 60 },
			perMinuteBp: 3486,
		});
	});

	test.each([
		["the second of the last death is out of it", 0, 0],
		["the next second is in it", 1, 1],
		["its last second is in it", 60, 1],
		["the second after is out of it", 61, 0],
	])("the window's edges: %s", (_, delay, taken) => {
		const { censored } = firstOf({
			deaths: [[400 - delay, 6]],
			take: [400, 100],
		});
		expect(censored).toEqual({ taken, seconds: Math.min(delay, 60) });
	});

	test("a level fight has no window", () => {
		const level: Deaths = [
			[370, 6],
			[372, 1],
		];
		expect(firstOf({ deaths: level, take: [400, 100] })).toMatchObject({
			censored: { taken: 0, seconds: 0 },
			perMinuteBp: 4512,
		});
	});

	test.each([
		["won by the same team", 7],
		["won by each team", 1],
	])("overlapping windows of fights %s count each second once", (_, pid) => {
		// (320, 380] and (350, 410]: 90 s, not 120.
		const deaths: Deaths = [
			[320, 6],
			[350, pid],
		];
		expect(firstOf({ deaths, take: [500, 100] })).toMatchObject({
			upSeconds: 200,
			censored: { taken: 0, seconds: 90 },
		});
	});

	test("a take in both teams' windows converts and is censored once", () => {
		const deaths: Deaths = [
			[350, 6],
			[380, 1],
		];
		for (const team of [100, 200] as const)
			expect(firstOf({ deaths, take: [400, team] })).toMatchObject({
				taken: 1,
				converted: 1,
				censored: { taken: 1, seconds: 50 },
			});
	});

	test("of a window that starts before the spawn, only the part with the dragon up is censored", () => {
		expect(firstOf({ deaths: [[270, 6]], take: [400, 100] })).toMatchObject({
			upSeconds: 100,
			censored: { taken: 0, seconds: 30 },
		});
		// Over before the spawn: nothing.
		expect(firstOf({ deaths: [[240, 6]], take: [400, 100] })).toMatchObject({
			censored: { taken: 0, seconds: 0 },
		});
	});

	test("the end of the game cuts the window with the dragon still up", () => {
		expect(firstOf({ deaths: [[580, 6]], end: 600 })).toEqual({
			taken: 0,
			converted: 0,
			upSeconds: 300,
			censored: { taken: 0, seconds: 20 },
			perMinuteBp: 0,
		});
	});

	test("a censored dragon still sets the next spawn, and the soul still ends them", () => {
		const { first, later } = aggregate([
			game({
				end: 2400,
				// The fights before the soul and before the elder.
				deaths: [
					[1250, 6],
					[1790, 6],
				],
				objectives: [
					[300, "dragon", 100],
					[620, "dragon", 100],
					[940, "dragon", 100],
					[1260, "dragon", 100],
					[1800, "dragon", 100],
				],
			}),
		]).bands.k35.dragonWait;
		expect(first).toMatchObject({ taken: 1, converted: 0, upSeconds: 0 });
		// Three of 20 s up, the last 10 s censored; the elder does not count.
		expect(later).toEqual({
			taken: 3,
			converted: 1,
			upSeconds: 60,
			censored: { taken: 1, seconds: 10 },
			perMinuteBp: 9093,
		});
	});
});

test("K35 is the same whatever the order of the games", () => {
	const games = Array.from({ length: 12 }, (_, index) =>
		game({
			objectives: [
				[300 + ((index * 37) % 200), "dragon", 100],
				[1200 + ((index * 53) % 400), "baron", 200],
			],
		}),
	);
	expect(aggregate([...games].reverse()).bands.k35).toEqual(
		aggregate(games).bands.k35,
	);
});

/** Deaths 3 s apart from second `from`, in `pids` order. */
const fight = (from: number, ...pids: number[]) =>
	pids.map((pid, index) => [from + index * 3, pid] as [number, number]);

test("K44 gives the shape of the fights from minute 14 and from minute 25", () => {
	const result = aggregate([
		game({
			end: 1800,
			winner: 100,
			deaths: [
				// Before 14:00: not counted.
				...fight(800, 6),
				// A single kill: clean.
				...fight(900, 6),
				// 3 v 1: a trade.
				...fight(1000, 6, 7, 2, 8),
				// 1 v 1: even.
				...fight(1200, 6, 1),
				// Five-man ace without losses: clean, 4+ and 5.
				...fight(1550, 6, 7, 8, 9, 10),
				// The game's winner loses four and kills one: a trade with 4+.
				...fight(1700, 1, 2, 3, 6, 4),
			],
		}),
		// It ends before 14:00: no minutes in either span.
		game({ end: 600, deaths: fight(300, 1) }),
		// It ends at 23:20, so 560 s from minute 14 and none from 25.
		game({ end: 1400, winner: 200, deaths: fight(1300, 1) }),
	]);
	expect(result.bands.k44).toEqual([
		// 4 fights in 660 + 560 s (20.3 min).
		{
			from: 14,
			fights: 4,
			per100Minutes: 20,
			cleanBp: 5000,
			tradeBp: 2500,
			evenBp: 2500,
			fourPlusBp: 0,
			fiveBp: 0,
		},
		// 2 fights in 300 s.
		{
			from: 25,
			fights: 2,
			per100Minutes: 40,
			cleanBp: 5000,
			tradeBp: 5000,
			evenBp: 0,
			fourPlusBp: 10000,
			fiveBp: 5000,
		},
	]);
});

test("K44 puts a fight in the span of its first death", () => {
	const { k44 } = aggregate([
		game({
			end: 2400,
			deaths: [
				// Starts at 13:55 and goes on after 14:00: not counted.
				...fight(835, 6, 7, 8, 9),
				// Starts at 24:55 and goes on after 25:00: from minute 14.
				...fight(1495, 6, 7, 8, 9),
			],
		}),
		// Starts at 25:00: from minute 25.
		game({ end: 2400, deaths: fight(1500, 1) }),
	]).bands;
	expect(k44.map(({ fights }) => fights)).toEqual([1, 1]);
	expect(k44[0].fourPlusBp).toBe(10000);
});

test("K45 measures the nexus line: from the winner's last inhibitor to the nexus with two towers between", () => {
	const winnerLine = (inhibitor: number, end: number) =>
		game({
			end,
			winner: 100,
			objectives: [
				[inhibitor, "inhibitor", 100],
				[inhibitor + 10, "tower", 100],
				[inhibitor + 20, "tower", 100],
			],
		});
	const result = aggregate([
		// 30 s in a game of 25:30.
		winnerLine(1500, 1530),
		// 30 s at 23:20.
		winnerLine(1370, 1400),
		// The last of two inhibitors counts: 25 s at 32:05.
		game({
			end: 1925,
			winner: 200,
			objectives: [
				[1800, "inhibitor", 200],
				[1900, "inhibitor", 200],
				[1905, "tower", 200],
				[1915, "tower", 200],
			],
		}),
		// 60 s at 41:40.
		winnerLine(2440, 2500),
		// Without an inhibitor of the winner: not counted.
		game({
			objectives: [
				[1900, "inhibitor", 200],
				[1910, "tower", 100],
				[1920, "tower", 100],
			],
		}),
		// The nexus towers had already fallen: none after the inhibitor.
		game({
			objectives: [
				[1700, "tower", 100],
				[1710, "tower", 100],
				[1900, "inhibitor", 100],
			],
		}),
		// Something else between the inhibitor and the nexus: not a clean line.
		game({
			objectives: [
				[1900, "inhibitor", 100],
				[1920, "baron", 100],
				[1940, "tower", 100],
				[1950, "tower", 100],
			],
		}),
		game({
			objectives: [
				[1900, "inhibitor", 100],
				[1940, "tower", 100],
				[1950, "tower", 200],
			],
		}),
		game({
			objectives: [
				[1900, "inhibitor", 100],
				[1940, "tower", 100],
			],
		}),
	]);
	expect(result.bands.k45).toEqual({
		all: { games: 4, p10: 25, p50: 30, p90: 60 },
		byDuration: [
			{ from: 0, games: 1, p10: 30, p50: 30, p90: 30 },
			{ from: 25, games: 1, p10: 30, p50: 30, p90: 30 },
			{ from: 30, games: 1, p10: 25, p50: 25, p90: 25 },
			{ from: 35, games: 0, p10: 0, p50: 0, p90: 0 },
			{ from: 40, games: 1, p10: 60, p50: 60, p90: 60 },
		],
	});
});

test("K46 counts the loser's players dead when the nexus falls, from zero to five", () => {
	const levels = Array.from({ length: 10 }, (_, index) =>
		index === 0 ? Array.from({ length: 17 }, (_, level) => 60 + level) : [],
	);
	const result = aggregate([
		// Nobody died.
		game({ end: 1800, winner: 100 }),
		// The loser's death 20 s before the end timed out at level 1: none dead.
		game({ end: 1800, winner: 100, deaths: [[1780, 6]] }),
		// The winner's deaths do not count.
		game({ end: 1800, winner: 200, deaths: fight(1790, 6, 7) }),
		// A level 18 player who died at 30:00 is dead for 60 s: still dead
		// 59 s later.
		game({
			end: 1859,
			winner: 200,
			levels,
			deaths: [
				[1800, 1],
				[1850, 6],
			],
		}),
		// Five-man ace right before the nexus.
		game({
			end: 1805,
			winner: 100,
			deaths: [6, 7, 8, 9, 10].map(
				(pid, index) => [1800 + index, pid] as [number, number],
			),
		}),
	]);
	expect(result.bands.k46).toEqual({
		games: 5,
		loserDead: [
			{ games: 3, bp: 6000 },
			{ games: 1, bp: 2000 },
			{ games: 0, bp: 0 },
			{ games: 0, bp: 0 },
			{ games: 0, bp: 0 },
			{ games: 1, bp: 2000 },
		],
	});
});

test("the winner's first inhibitor: defenders alive and games that end within 30 and 60 s", () => {
	const deadAt = (second: number, ...pids: number[]) =>
		pids.map((pid) => [second, pid] as [number, number]);
	const { firstInhibitor } = aggregate([
		// Two defenders alive; it ends 30 s later. A second inhibitor does not count.
		game({
			end: 1830,
			deaths: deadAt(1799, 6, 7, 8),
			objectives: [
				[1800, "inhibitor", 100],
				[1830, "inhibitor", 100],
			],
		}),
		// Five alive; it ends 31 s later.
		game({ end: 1831, objectives: [[1800, "inhibitor", 100]] }),
		// Red wins with blue all dead; it ends 60 s later. Blue's own
		// inhibitor before does not count.
		game({
			end: 1860,
			winner: 200,
			deaths: deadAt(1799, 1, 2, 3, 4, 5),
			objectives: [
				[1700, "inhibitor", 100],
				[1800, "inhibitor", 200],
			],
		}),
		// The winner's own dead do not count: five alive; 61 s later.
		game({
			end: 1861,
			deaths: deadAt(1799, 1, 2),
			objectives: [[1800, "inhibitor", 100]],
		}),
		// Without an inhibitor of the winner: not counted.
		game({ end: 1900, objectives: [[1800, "inhibitor", 200]] }),
	]).base;
	const none = { games: 0, bp: 0, end30Bp: 0, end60Bp: 0 };
	expect(firstInhibitor).toEqual({
		games: 4,
		byAlive: [
			{ games: 1, bp: 2500, end30Bp: 0, end60Bp: 10000 },
			none,
			{ games: 1, bp: 2500, end30Bp: 10000, end60Bp: 10000 },
			none,
			none,
			{ games: 2, bp: 5000, end30Bp: 0, end60Bp: 5000 },
		],
	});
});

test("an empty input aggregates to zero without dividing by zero", () => {
	const { bands, levelCurve, pace, base } = aggregate([]);
	expect(bands.k19.baron.moreBp).toBe(0);
	expect(bands.k22.deaths).toBe(0);
	expect(bands.k35.firstDragon).toEqual({ games: 0, p10: 0, p50: 0, p90: 0 });
	expect(bands.k35.soul.bp).toBe(0);
	expect(bands.k38).toEqual({
		games: 0,
		fewer: { games: 0, bp: 0 },
		fewWinners: { games: 0, bp: 0 },
		untouchedLosers: { games: 0, bp: 0 },
	});
	expect(
		bands.k44.map(({ fights, per100Minutes }) => fights + per100Minutes),
	).toEqual([0, 0]);
	expect(bands.k45.all).toEqual({ games: 0, p10: 0, p50: 0, p90: 0 });
	expect(bands.k46.loserDead.every(({ games, bp }) => !games && !bp)).toBe(
		true,
	);
	expect(levelCurve.top).toEqual([]);
	expect(pace.gold.minutes).toEqual([]);
	expect(pace.firstTower.games).toBe(0);
	expect(base.firstInhibitor.games).toBe(0);
	expect(base.firstInhibitor.byAlive.every(({ bp }) => !bp)).toBe(true);
	expect(base.baron.barons).toBe(0);
});

test("the published JSON keeps lists and objects of numbers on one line (#1535)", () => {
	const text = serializeTimelines({
		games: { LCK: 1 },
		list: [1, 2],
	} as unknown as RealTimelines);
	expect(text).toBe('{\n\t"games": { "LCK": 1 },\n\t"list": [1, 2]\n}\n');
});

test("the published JSON is deterministic, small and validates", () => {
	const result = aggregate([game({ deaths: [[50, 7]] })]);
	const file: RealTimelines = {
		provenance: {
			source: "Leaguepedia",
			domain: "lol.fandom.com",
			licence: "CC BY-SA 3.0",
			attribution: "x",
			season: 2026,
		},
		games: { LCK: 1 },
		...result,
		bands: { k10: fullTeams([]), ...result.bands },
		roles: roleReference([], []),
	};
	const a = serializeTimelines(file);
	expect(serializeTimelines(file)).toBe(a);
	expect(a.length).toBeLessThan(14_000);
	expect(a.endsWith("\n")).toBe(true);
	expect(realTimelinesSchema.parse(JSON.parse(a))).toEqual(file);
});

test("the schema rejects per-game data and unknown fields", () => {
	const file = JSON.parse(
		serializeTimelines({
			provenance: {
				source: "Leaguepedia",
				domain: "lol.fandom.com",
				licence: "CC BY-SA 3.0",
				attribution: "x",
				season: 2026,
			},
			games: { LCK: 1 },
			...aggregate([]),
			bands: { k10: fullTeams([]), ...aggregate([]).bands },
			roles: roleReference([], []),
		}),
	);
	expect(() =>
		realTimelinesSchema.parse({ ...file, games: [{ id: "x" }] }),
	).toThrow();
	expect(() => realTimelinesSchema.parse({ ...file, perGame: [] })).toThrow();
});

test("the pro order and spacing of a fight's deaths, from 14:00 (#1467)", () => {
	const red = (pid: number) => pid + 5;
	const games = [
		game({
			deaths: [
				// Before 14:00: not counted.
				[600, red(1)],
				[605, 1],
				[606, red(2)],
				// 15:00: red loses 2, blue 1, blue's first: the winner's deaths first.
				[900, 1],
				[904, red(1)],
				[910, red(3)],
				// 20:00: red loses 3 around blue's death: interleaved.
				[1200, red(2)],
				[1200, 2],
				[1215, red(4)],
				[1220, red(5)],
				// 25:00: red loses 2 and then blue 1: the winner's deaths last.
				[1500, red(1)],
				[1501, red(2)],
				[1503, 3],
				// 30:00: an even fight and a clean one: no order, but their gaps count.
				[1800, 4],
				[1802, red(4)],
				[2100, red(3)],
				[2107, red(4)],
			],
		}),
	];
	const plays = proPlays(games);
	// By how many the loser lost (2, 3, 4 or more): first, interleaved, last.
	expect(plays.deathOrder).toEqual([
		[1, 0, 1],
		[0, 1, 0],
		[0, 0, 0],
	]);
	// Seconds between one death and the next in the fights (0 to 15).
	const gaps = Array.from({ length: 16 }, () => 0);
	for (const gap of [4, 6, 0, 15, 5, 1, 2, 2, 7])
		gaps[gap] = (gaps[gap] ?? 0) + 1;
	expect(plays.deathGaps).toEqual(gaps);
});

test("the pro fights of two or more deaths, those all in a lane, and the seconds played, by phase (#1465)", () => {
	const plays = proPlays([
		game({
			end: 2000,
			// The fight before 14:00 is all in the top lane.
			kills: [
				[600, 1, 7, [], 1000, 8000, 0],
				[605, 7, 1, [], 1000, 8100, 0],
			],
			deaths: [
				// Before 2:00: not counted.
				[100, 1],
				[105, 6],
				// From 2:00 to 14:00.
				[600, 1],
				[605, 7],
				// From 14:00 to 25:00; a lone death is no fight.
				[900, 2],
				[903, 8],
				[1000, 3],
				// From 25:00.
				[1600, 4],
				[1601, 9],
			],
		}),
	]);
	expect(plays.fightRate).toEqual([
		[1, 1, 720],
		[1, 0, 660],
		[1, 0, 500],
	]);
});

test("each team's first inhibitor by players up, with and without the baron's buff (K19)", () => {
	const plays = proPlays([
		game({
			end: 2100,
			deaths: [[1895, 1]],
			objectives: [
				[1700, "baron", 100],
				// Blue's first, with the buff, five against five.
				[1800, "inhibitor", 100],
				// Red's first, without it, five against four.
				[1900, "inhibitor", 200],
				// Blue's second: not counted.
				[1950, "inhibitor", 100],
			],
		}),
	]);
	// More, even and fewer players up than the rival.
	expect(plays.firstInhibitors).toEqual({
		baron: [0, 1, 0],
		other: [1, 0, 0],
	});
});

test("a first inhibitor 179 s after its team's baron has the buff, and one at 180 s no longer (K19, #1896)", () => {
	const at = (second: number) =>
		proPlays([
			game({
				end: 2100,
				objectives: [
					[1700, "baron", 100],
					[second, "inhibitor", 100],
				],
			}),
		]).firstInhibitors;
	expect(at(1879)).toEqual({ baron: [0, 1, 0], other: [0, 0, 0] });
	expect(at(1880)).toEqual({ baron: [0, 0, 0], other: [0, 1, 0] });
});

test("each team's first inhibitor by minute from 20:00 to 29:59, and the seconds played in each (K19)", () => {
	const plays = proPlays([
		game({
			end: 1290,
			objectives: [
				// Blue's first at 20:30; its second is not counted.
				[1230, "inhibitor", 100],
				[1250, "inhibitor", 100],
			],
		}),
		game({
			end: 1900,
			// Red's first at 26:40.
			objectives: [[1600, "inhibitor", 200]],
		}),
	]);
	expect(plays.firstInhibitorMinutes).toEqual({
		taken: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0],
		// The first game ends 30 s into minute 21; the second plays them all.
		seconds: [120, 90, 60, 60, 60, 60, 60, 60, 60, 60],
	});
});

test("the games by how many inhibitors fell in them, and how many of those were a team's second or later (#1474)", () => {
	const plays = proPlays([
		game({ objectives: [] }),
		game({
			objectives: [
				// Blue's first and second, red's first, blue's third.
				[1500, "inhibitor", 100],
				[1520, "inhibitor", 100],
				[1600, "inhibitor", 200],
				[2000, "inhibitor", 100],
			],
		}),
	]);
	expect(plays.inhibitors).toEqual({
		all: [1, 0, 0, 0, 1],
		later: [1, 0, 1],
	});
});

test("the games by their base turrets, and those that fell before 25:00 (#1474)", () => {
	const plays = proPlays([
		game({
			turrets: [
				[1400, 200, "mid", 3],
				// Outer and inner turrets do not count.
				[900, 200, "top", 1],
				[1100, 200, "top", 2],
				[1800, 100, "bot", 3],
			],
		}),
		game({ turrets: [[1499, 100, "top", 3]] }),
	]);
	expect(plays.baseTurrets).toEqual({ all: [0, 1, 1], before25: 2 });
});

test("the inhibitors taken with the rival's base open and no reach, and the seconds it stood so (#1474)", () => {
	const plays = proPlays([
		// Blue opens red's base at 30:00 against five up and takes another at
		// 31:00 against five: one inhibitor. A third at 32:00 against two up
		// has the reach and does not count, nor do the seconds red has three
		// dead. The base stays open from 30:01 to 36:59.
		game({
			end: 2400,
			deaths: [
				[1915, 6],
				[1915, 7],
				[1915, 8],
			],
			objectives: [
				[1800, "inhibitor", 100],
				[1860, "inhibitor", 100],
				[1920, "inhibitor", 100],
			],
		}),
	]);
	expect(plays.openBase.inhibitors).toBe(1);
	expect(plays.openBase.seconds).toBeGreaterThan(1915 - 1801);
	expect(plays.openBase.seconds).toBeLessThan(2220 - 1801);
});

test("the published pro plays are deterministic, small and validate (#1396)", () => {
	const file = {
		provenance: {
			source: "Leaguepedia",
			domain: "lol.fandom.com",
			licence: "CC BY-SA 3.0",
			attribution: "x",
			season: 2026,
		},
		games: { LCK: 1 },
		...proPlays([game({ deaths: [[50, 7]] })]),
	} as const;
	const a = serializeTimelines(file);
	expect(serializeTimelines(file)).toBe(a);
	expect(a.length).toBeLessThan(6_000);
	expect(realProPlaysSchema.parse(JSON.parse(a))).toEqual(file);
});

test("the real pro champions file validates, comes from the same games as timelines.json and stays under 1,000 characters (#1548)", async () => {
	const read = (name: string) =>
		readFile(
			new URL(`../../packages/core/content/real/${name}`, import.meta.url),
			"utf8",
		);
	const text = await read("pro-champions.json");
	const file = realProChampionsSchema.parse(JSON.parse(text));
	const timelines = JSON.parse(await read("timelines.json"));
	expect(file.provenance).toEqual(timelines.provenance);
	expect(file.games).toEqual(timelines.games);
	// Just above what it needs (#1548, user 14-12): a few counts and ratios.
	expect(text.length).toBeLessThan(1_000);
});

test("the real pro plays file validates, comes from the same games as timelines.json and stays small (#1396)", async () => {
	const read = (name: string) =>
		readFile(
			new URL(`../../packages/core/content/real/${name}`, import.meta.url),
			"utf8",
		);
	const text = await read("pro-plays.json");
	const plays = realProPlaysSchema.parse(JSON.parse(text));
	const timelines = realTimelinesSchema.parse(
		JSON.parse(await read("timelines.json")),
	);
	expect(plays.provenance).toEqual(timelines.provenance);
	expect(plays.games).toEqual(timelines.games);
	// 6,000 since #1467, approved by the user on 11-12: the order and spacing
	// of fight deaths did not fit in 4,000 with their full names.
	expect(text.length).toBeLessThan(6_000);
	// Every game counts once by its inhibitors (#1474).
	const total = timelines.bands.k38.games;
	for (const counts of [
		plays.inhibitors.all,
		plays.inhibitors.later,
		plays.baseTurrets.all,
	])
		expect(counts.reduce((all, n) => all + n, 0)).toBe(total);
	expect(plays.openBase.inhibitors).toBeLessThan(
		plays.inhibitors.later.reduce((all, n, later) => all + n * later, 0),
	);
	// Every converted K20 fight has its delay.
	expect(
		plays.conversionDelays.map((delays) =>
			delays.reduce((sum, n) => sum + n, 0),
		),
	).toEqual(timelines.bands.k20.map(({ converted }) => converted));
	// Every pick, fight kill and gank kill with a killer counts once.
	const sum = (counts: Record<string, number>) =>
		Object.values(counts).reduce((all, value) => all + value, 0);
	expect(sum(plays.killers.hunt)).toBeGreaterThan(0);
	// Fights from 14:00, about 9 per game: for every number the loser
	// loses, the most common fight is clean (the winner loses nobody).
	const moments = plays.trades.flat().reduce((all, n) => all + n, 0);
	expect(moments).toBeGreaterThan(5 * timelines.bands.k38.games);
	for (const row of plays.trades) expect(row[0]).toBe(Math.max(...row));
	// #1467: as many gaps as deaths after the first of each fight, and the
	// winner's deaths come between the loser's in most of the bigger fights.
	expect(plays.deathGaps.reduce((all, n) => all + n, 0)).toBeGreaterThan(
		moments,
	);
	const [, three = [], four = []] = plays.deathOrder;
	for (const row of [three, four]) expect(row[1]).toBe(Math.max(...row));
	expect(sum(plays.killers.hunt)).toBeLessThanOrEqual(
		sum(timelines.variety.single.from14Roles),
	);
});

test("the real pro early plays file validates, comes from the same games as pro-plays.json and stays small (#1301)", async () => {
	const read = (name: string) =>
		readFile(
			new URL(`../../packages/core/content/real/${name}`, import.meta.url),
			"utf8",
		);
	const text = await read("pro-early.json");
	const early = realProEarlySchema.parse(JSON.parse(text));
	const plays = realProPlaysSchema.parse(
		JSON.parse(await read("pro-plays.json")),
	);
	const sum = (counts: number[]) => counts.reduce((all, n) => all + n, 0);
	expect(early.provenance).toEqual(plays.provenance);
	expect(early.games).toEqual(plays.games);
	expect(text.length).toBeLessThan(800);
	// The same plays pro-plays.json counts over the twelve minutes.
	expect(sum(early.skirmishes)).toBe(sum(plays.earlyTrades.flat()));
	expect(sum(early.laneKills)).toBe(sum(plays.laneKills));
	// Each gank or skirmish has a death, and each lane kill is one.
	expect(sum(early.deaths)).toBeGreaterThan(
		sum(early.ganks) + sum(early.skirmishes) + sum(early.laneKills),
	);
});

test("the real pro ganks file validates, comes from the same games as timelines.json and stays small (#1535)", async () => {
	const read = (name: string) =>
		readFile(
			new URL(`../../packages/core/content/real/${name}`, import.meta.url),
			"utf8",
		);
	const text = await read("pro-ganks.json");
	const ganks = realProGanksSchema.parse(JSON.parse(text));
	const timelines = realTimelinesSchema.parse(
		JSON.parse(await read("timelines.json")),
	);
	expect(ganks.provenance).toEqual(timelines.provenance);
	expect(ganks.games).toEqual(timelines.games);
	expect(ganks.gankTrades.firstBot).toEqual({ bot: 668, support: 404 });
	expect(text.length).toBeLessThan(1_400);
	// The gank moments without a roam kill are fewer than all of them (K72).
	const { score, victims, gankers } = ganks.gankTrades;
	const moments = score.flat().reduce((all, n) => all + n, 0);
	expect(moments).toBeLessThan(timelines.variety.loneGanks.kills);
	// Every other death of a moment has its role, nothing dropped: the ganked
	// side's after the gank's own, and all of the gankers'.
	const total = (table: number[][][]) =>
		table.flat(2).reduce((all, n) => all + n, 0);
	const deaths = (side: (lost: number, traded: number) => number) =>
		score.reduce(
			(all, row, i) =>
				all + row.reduce((sum, n, traded) => sum + n * side(i + 1, traded), 0),
			0,
		);
	expect(total(victims)).toBe(deaths((lost) => lost - 1));
	expect(total(gankers)).toBe(deaths((_, traded) => traded));
});

test("the real file in the repo validates and covers the five leagues without LPL", async () => {
	const text = await readFile(
		new URL("../../packages/core/content/real/timelines.json", import.meta.url),
		"utf8",
	);
	const file = realTimelinesSchema.parse(JSON.parse(text));
	expect(Object.keys(file.games).sort()).toEqual([
		"CBLOL",
		"LCK",
		"LCP",
		"LCS",
		"LEC",
	]);
	expect(text).not.toMatch(/puuid|LOLTMNT|V5 data/);
	// K35: every game has a dragon, and most a baron; K38 covers every
	// game, and its report figures are subsets of the band.
	const total = Object.values(file.games).reduce<number>(
		(sum, n) => sum + (n ?? 0),
		0,
	);
	// K10: every league with timelines, and fewer than all their fights.
	const { leagues, zones } = file.bands.k10;
	expect(Object.keys(leagues)).toEqual(Object.keys(file.games));
	const full = Object.values(leagues).reduce((sum, l) => sum + l.fights, 0);
	expect(full).toBeGreaterThan(total);
	expect(full).toBeLessThan(zones.fights);
	expect(file.bands.k35.firstDragon.games).toBeGreaterThan(total * 0.95);
	expect(file.bands.k35.firstBaron.games).toBeGreaterThan(total / 2);
	expect(file.bands.k38.games).toBe(total);
	expect(file.bands.k38.fewWinners.games).toBeLessThanOrEqual(
		file.bands.k38.fewer.games,
	);
	expect(text.length).toBeLessThan(16_000);
	// Plan 45 (#1394): every game counts, and the picks' zones are a subset of their roles.
	expect(file.variety.moments.all.games).toBe(total);
	expect(file.variety.grubs.games).toBe(total);
	expect(file.variety.ganks.per100).toBeGreaterThan(0);
	const sum = (counts: Record<string, number>) =>
		Object.values(counts).reduce((all, value) => all + value, 0);
	expect(sum(file.variety.single.from14Zones)).toBeLessThanOrEqual(
		sum(file.variety.single.from14Roles),
	);
	// Plan 39: K44 spans from minute 14 and 25, K45 the clean nexus lines
	// and K46 every game by the loser's dead.
	expect(file.bands.k44.map(({ from }) => from)).toEqual([14, 25]);
	expect(file.bands.k44[1].fights).toBeGreaterThan(total);
	expect(file.bands.k45.all.games).toBeGreaterThan(total / 2);
	expect(
		file.bands.k45.byDuration.reduce((sum, { games }) => sum + games, 0),
	).toBe(file.bands.k45.all.games);
	expect(file.bands.k46.games).toBe(total);
	expect(
		file.bands.k46.loserDead.reduce((sum, { games }) => sum + games, 0),
	).toBe(total);
	// #1113: team gold every 5 minutes and structure pace, as aggregates.
	const { pace } = file;
	expect(pace.gold.minutes[0]?.minute).toBe(5);
	expect(pace.gold.minutes.length).toBeGreaterThan(5);
	expect(pace.gold.end.games).toBeGreaterThan(total * 0.95);
	expect(pace.towers.games).toBe(total);
	expect(pace.firstTower.games).toBeGreaterThan(total * 0.95);
	expect(pace.spans).toHaveLength(8);
	// #1220: lane towers from minute 14 to 25, barons, the nexus line by
	// stretches over K45's games and the winner's first inhibitor.
	const { base } = file;
	expect(base.laneTowers.minutes.map(({ minute }) => minute)).toEqual(
		Array.from({ length: 12 }, (_, index) => 14 + index),
	);
	expect(base.laneTowers.minutes[0]?.games).toBeGreaterThan(total * 0.95);
	expect(base.baron.barons).toBeGreaterThan(total / 2);
	expect(base.nexusLine.toNexus.games).toBe(file.bands.k45.all.games);
	expect(base.firstInhibitor.games).toBeGreaterThan(total * 0.9);
	expect(
		base.firstInhibitor.byAlive.reduce((sum, { games }) => sum + games, 0),
	).toBe(base.firstInhibitor.games);
});

test("timelines are fetched once per page, politely, and cached reduced", async () => {
	let now = 0;
	const sleeps: number[] = [];
	const urls: URL[] = [];
	const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
		const url = new URL(String(input));
		urls.push(url);
		expect(new Headers(init?.headers).get("user-agent")).toBe(
			"RiftLegendsDataPipeline/0.1",
		);
		if (url.searchParams.get("action") === "cargoquery")
			return Response.json({
				cargoquery: [
					{
						title: {
							League: "LoL Champions Korea",
							Page: "V5 data:A/Timeline",
							Game: "Game A",
						},
					},
					{
						title: {
							League: "LoL Champions Korea",
							Page: "V5 data:B/Timeline",
							Game: "Game B",
						},
					},
					{
						title: {
							League: "LoL EMEA Championship",
							Page: "V5 data:C/Timeline",
							Game: "Game C",
						},
					},
				],
			});
		const title = url.searchParams.get("titles");
		if (title === "V5 data:B/Timeline")
			return Response.json({ query: { pages: { "-1": { missing: "" } } } });
		return Response.json({
			query: {
				pages: {
					"1": {
						revisions: [
							{ slots: { main: { "*": JSON.stringify(rawTimeline) } } },
						],
					},
				},
			},
		});
	});
	const client = new Client({
		cacheDir: dir,
		fetch,
		now: () => now,
		sleep: async (ms) => {
			sleeps.push(ms);
			now += ms;
		},
	});
	const first = await acquireTimelines(client, 2026, "2026-11-26");
	expect(first.counts).toEqual({ LCK: 1, LEC: 1 });
	// Each digest keeps its Leaguepedia game id, to find its players later.
	expect(first.games.map(({ id, league }) => [id, league])).toEqual([
		["Game A", "LCK"],
		["Game C", "LEC"],
	]);
	const pageCalls = urls.filter((u) => u.searchParams.has("titles"));
	expect(pageCalls).toHaveLength(3);
	// Page requests are spaced by at least 2 s.
	expect(Math.max(...sleeps)).toBeGreaterThanOrEqual(2000);
	const list = urls.find((u) => u.searchParams.get("action") === "cargoquery");
	expect(list?.searchParams.get("where")).toContain("T.Year='2026'");
	expect(list?.searchParams.get("where")).toContain("< '2026-11-26'");
	expect(list?.searchParams.get("where")).not.toContain("Tencent");
	expect(list?.searchParams.get("fields")).toContain("SG.GameId=Game");
	// A second run is served from the cache, which holds digests, not timelines.
	await acquireTimelines(client, 2026, "2026-11-26");
	expect(fetch).toHaveBeenCalledTimes(4);
	const cached = (await import("node:fs/promises")).readdir(dir);
	for (const name of await cached) {
		const body = await readFile(join(dir, name), "utf8");
		expect(body).not.toContain("secret-player-id");
	}
});

/** A cached digest of an older shape: `older` strips what it did not keep. */
const olderDigests: [string, (digest: Partial<GameDigest>) => object][] = [
	["the team gold (#1113)", ({ gold5, goldEnd, ...rest }) => rest],
	["the player detail (D5, #1329)", ({ players, ...rest }) => rest],
	["the kills (#1394)", ({ kills, ...rest }) => rest],
	["the grubs (#1394)", ({ grubs, ...rest }) => rest],
	["the turrets (#1394)", ({ turrets, ...rest }) => rest],
	[
		"the final CS of each participant (#1329, review)",
		({ players, ...rest }) => {
			const { csEnd, ...detail } = players ?? emptyPlayers();
			return { ...rest, players: detail };
		},
	],
];
describe.each(olderDigests)("a digest cached before %s", (_, older) => {
	const url = wikiUrl({
		action: "query",
		prop: "revisions",
		rvprop: "content",
		rvslots: "main",
		titles: "V5 data:A/Timeline",
	});
	const oldCache = async () => {
		const old = older(game());
		await writeFile(
			cacheFile(dir, url),
			JSON.stringify({
				retrievedAt: "2026-11-25T00:00:00Z",
				body: { digest: old },
			}),
		);
	};
	const respond = () =>
		vi.fn<typeof globalThis.fetch>(async (input) => {
			const asked = new URL(String(input));
			if (asked.searchParams.get("action") === "cargoquery")
				return Response.json({
					cargoquery: [
						{
							title: {
								League: "LoL Champions Korea",
								Page: "V5 data:A/Timeline",
								Game: "Game A",
							},
						},
					],
				});
			return Response.json({
				query: {
					pages: {
						"1": {
							revisions: [
								{
									slots: {
										main: { "*": JSON.stringify(laneTimeline(12)) },
									},
								},
							],
						},
					},
				},
			});
		});

	test("is stale: it is requested again and replaced, not read as empty", async () => {
		await oldCache();
		const fetch = respond();
		const client = new Client({ cacheDir: dir, fetch, sleep: async () => {} });
		const { games } = await acquireTimelines(client, 2026, "2026-11-26");
		expect(games[0]?.digest.gold5).toHaveLength(2);
		expect(
			fetch.mock.calls.filter(([input]) => String(input).includes("titles=")),
		).toHaveLength(1);
		// The next run is served from the new cache.
		await acquireTimelines(client, 2026, "2026-11-26");
		expect(fetch).toHaveBeenCalledTimes(2);
	});
});

test("data:timelines writes last season's player and team stats of the six leagues, and the role reference (plan 42)", async () => {
	const out = join(dir, "real");
	await (await import("node:fs/promises")).mkdir(join(out, "champions"), {
		recursive: true,
	});
	await writeFile(join(out, "champions", "champions.json"), "[]");
	const lines = (["top", "jungle", "mid", "bot", "support"] as const).flatMap(
		(role) => [
			line(`A-${role}`, { role, team: "Alpha" }),
			line(`B-${role}`, { role, team: "Beta" }),
		],
	);
	for (const { id } of leagues)
		await writeFile(
			join(out, `${id.toLowerCase()}.json`),
			JSON.stringify(
				snapshot([{ ...snapshotGame(0, lines), id: `${id} Game` }], id),
			),
		);
	// Every scoreboard line has 220 CS: the last frame says the same.
	const raw = laneTimeline(20);
	for (const frame of Object.values(raw.frames.at(-1)?.participantFrames ?? {}))
		Object.assign(frame, { minionsKilled: 200, jungleMinionsKilled: 20 });
	const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
		const url = new URL(String(input));
		if (url.searchParams.get("action") === "cargoquery")
			return Response.json({
				cargoquery: [
					{
						title: {
							League: "LoL Champions Korea",
							Page: "V5 data:A/Timeline",
							Game: "LCK Game",
						},
					},
				],
			});
		return Response.json({
			query: {
				pages: {
					"1": {
						revisions: [{ slots: { main: { "*": JSON.stringify(raw) } } }],
					},
				},
			},
		});
	});
	const client = new Client({
		cacheDir: join(dir, "cache"),
		fetch,
		sleep: async () => {},
	});
	const result = await writeTimelines(
		{ outputDir: out, cacheDir: join(dir, "cache") },
		2026,
		"2026-11-26",
		client,
	);
	const read = async (name: string) =>
		JSON.parse(await readFile(join(out, name), "utf8"));
	const players = await read("player-stats.json");
	const teams = await read("team-stats.json");
	expect(players.provenance).toMatchObject({
		source: "Leaguepedia",
		season: 2026,
	});
	// Ten players in each of the six leagues; only LCK's game has a timeline.
	expect(players.players).toHaveLength(60);
	const detailed = (league: string) =>
		players.players
			.filter((row: { league: string }) => row.league === league)
			.every((row: { detailedGames: number }) => row.detailedGames === 1);
	expect([detailed("LCK"), detailed("LPL")]).toEqual([true, false]);
	expect(teams.teams).toHaveLength(12);
	const timelines = realTimelinesSchema.parse(await read("timelines.json"));
	expect(timelines.roles.mid.games).toBe(2);
	// The run reports the timeline sides that CS re-mapped or dropped (I2).
	expect(result.oddities).toEqual({ remapped: 0, dropped: 0 });
});

test("data:timelines without champions/champions.json fails and says to run data:champions first (#1539)", async () => {
	const fetch = vi.fn<typeof globalThis.fetch>(async () => {
		throw new Error("No request expected");
	});
	const client = new Client({
		cacheDir: join(dir, "cache"),
		fetch,
		sleep: async () => {},
	});
	await expect(
		writeTimelines(
			{ outputDir: join(dir, "real"), cacheDir: join(dir, "cache") },
			2026,
			"2026-11-26",
			client,
		),
	).rejects.toThrow(/champions\.json.*pnpm data:champions/);
	expect(fetch).not.toHaveBeenCalled();
});

test("the real pro towers file validates, comes from the same games as timelines.json and stays small (#1478)", async () => {
	const read = (name: string) =>
		readFile(
			new URL(`../../packages/core/content/real/${name}`, import.meta.url),
			"utf8",
		);
	const text = await read("pro-towers.json");
	const file = realProTowersSchema.parse(JSON.parse(text));
	const timelines = realTimelinesSchema.parse(
		JSON.parse(await read("timelines.json")),
	);
	expect(file.provenance).toEqual(timelines.provenance);
	expect(file.games).toEqual(timelines.games);
	// A few counts, like pro-champions.json.
	expect(text.length).toBeLessThan(1_000);
	// Every outer tower that fell from 15:00 opened an inner one.
	const falls = (spans: readonly (readonly number[])[]) =>
		spans.reduce((all, [n = 0]) => all + n, 0);
	expect(falls(file.laneTowers.inner)).toBeLessThan(
		falls(file.laneTowers.outer),
	);
});

test("the real pro base file validates, comes from the same games as timelines.json and stays small (#1951)", async () => {
	const read = (name: string) =>
		readFile(
			new URL(`../../packages/core/content/real/${name}`, import.meta.url),
			"utf8",
		);
	const text = await read("pro-base.json");
	const file = realProBaseSchema.parse(JSON.parse(text));
	const timelines = realTimelinesSchema.parse(
		JSON.parse(await read("timelines.json")),
	);
	expect(file.provenance).toEqual(timelines.provenance);
	expect(file.games).toEqual(timelines.games);
	expect(text.length).toBeLessThan(2_000);
	// A fight or none: the sieges without the numbers add up.
	const { fights, quiet, starts } = file.nexusSieges;
	for (const buff of ["alone", "buffed"] as const) {
		const [fought, all] = fights[buff];
		expect(quiet[buff][1]).toBe(all - fought);
		const started = starts[buff].reduce((sum, [n]) => sum + n, 0);
		expect(started).toBeLessThanOrEqual(all);
	}
});

test("the real pro plates file validates, comes from the same games as timelines.json and stays small (#2028)", async () => {
	const read = (name: string) =>
		readFile(
			new URL(`../../packages/core/content/real/${name}`, import.meta.url),
			"utf8",
		);
	const text = await read("pro-plates.json");
	const file = realProPlatesSchema.parse(JSON.parse(text));
	const timelines = realTimelinesSchema.parse(
		JSON.parse(await read("timelines.json")),
	);
	expect(file.provenance).toEqual(timelines.provenance);
	expect(file.games).toEqual(timelines.games);
	expect(text.length).toBeLessThan(3_000);
	// Before 15:00 two lanes lose far more than twice what mid does.
	const fifths = (lanes: typeof file.mid) =>
		lanes.plates.flat().reduce((sum, taken) => sum + (taken.at(-1) ?? 0), 0);
	expect(fifths(file.side)).toBeGreaterThan(5 * fifths(file.mid));
});

test("the real pro gold file validates, comes from the same games as timelines.json and gives the core's early weights (#1301)", async () => {
	const read = (name: string) =>
		readFile(
			new URL(`../../packages/core/content/real/${name}`, import.meta.url),
			"utf8",
		);
	const text = await read("pro-gold.json");
	const file = realProGoldSchema.parse(JSON.parse(text));
	const timelines = realTimelinesSchema.parse(
		JSON.parse(await read("timelines.json")),
	);
	expect(file.provenance).toEqual(timelines.provenance);
	expect(file.games).toEqual(timelines.games);
	expect(text.length).toBeLessThan(1_000);
	// `EARLY_WEIGHT` of the core, from 1,579 of these games: 2 points apart at most.
	const weights = {
		fight: [43.7, 58.2],
		siege: [52.5, 64.5],
		objective: [39.4, 80.1],
	} as const;
	for (const contest of ["fight", "siege", "objective"] as const) {
		const { until15, until20, from15 } = file[contest];
		const [early, middle] = weights[contest];
		expect(Math.abs((100 * until15.slope) / from15.slope - early)).toBeLessThan(
			2,
		);
		expect(
			Math.abs((100 * until20.slope) / from15.slope - middle),
		).toBeLessThan(2);
	}
});

test("the real pro leads file validates, comes from the same games as timelines.json and stays small (#2073)", async () => {
	const read = (name: string) =>
		readFile(
			new URL(`../../packages/core/content/real/${name}`, import.meta.url),
			"utf8",
		);
	const text = await read("pro-leads.json");
	const file = realProLeadsSchema.parse(JSON.parse(text));
	const timelines = realTimelinesSchema.parse(
		JSON.parse(await read("timelines.json")),
	);
	expect(file.provenance).toEqual(timelines.provenance);
	expect(file.games).toEqual(timelines.games);
	expect(text.length).toBeLessThan(2_000);
	// More lanes open, more players up and a later minute end more games.
	const [early, late] = file.closings.shares;
	for (const [span, cells] of [early, late].entries())
		for (const [i, up] of cells.entries())
			for (const [open, share] of up.entries()) {
				expect(share).toBeGreaterThan(up[open - 1] ?? 0);
				expect(share).toBeGreaterThan(cells[i - 1]?.[open] ?? 0);
				if (span) expect(share).toBeGreaterThan(early[i]?.[open] ?? 0);
			}
});

test("the real pro barons file validates, comes from the same games as timelines.json and stays small (#2005)", async () => {
	const read = (name: string) =>
		readFile(
			new URL(`../../packages/core/content/real/${name}`, import.meta.url),
			"utf8",
		);
	const text = await read("pro-barons.json");
	const file = realProBaronsSchema.parse(JSON.parse(text));
	const timelines = realTimelinesSchema.parse(
		JSON.parse(await read("timelines.json")),
	);
	expect(file.provenance).toEqual(timelines.provenance);
	expect(file.games).toEqual(timelines.games);
	expect(text.length).toBeLessThan(2_000);
	// The baron helps its holder in a fight, and gold tells less than without it (#2069).
	expect(file.holder.edge).toBeGreaterThan(5000);
	expect(file.holder.perPercent).toBeLessThan(file.gold.quiet.first);
	// The takes of each part are other ones: they cannot add up to more barons.
	const { baronAfterPick } = realProLeadsSchema.parse(
		JSON.parse(await read("pro-leads.json")),
	);
	const { quiet, fights } = file;
	const taken =
		[...quiet.first, ...quiet.later].reduce(
			(sum, { taken }) => sum + taken,
			0,
		) +
		[
			...fights.first.flat(),
			...fights.later,
			...baronAfterPick.first,
			...baronAfterPick.later,
		].reduce((sum, [n]) => sum + n, 0);
	const { perGame } = timelines.bands.k35.baron;
	expect(taken).toBeLessThanOrEqual(
		perGame.reduce((sum, games, barons) => sum + games * barons, 0) +
			// The last bucket is five or more.
			(perGame.at(-1) ?? 0) * 5,
	);
});

test("the real pro fights file validates, comes from the same games as timelines.json and adds up to their fights of two or more deaths from 14:00 (#1471)", async () => {
	const read = (name: string) =>
		readFile(
			new URL(`../../packages/core/content/real/${name}`, import.meta.url),
			"utf8",
		);
	const text = await read("pro-fights.json");
	const file = realProFightsSchema.parse(JSON.parse(text));
	const timelines = realTimelinesSchema.parse(
		JSON.parse(await read("timelines.json")),
	);
	const plays = JSON.parse(await read("pro-plays.json"));
	expect(file.provenance).toEqual(timelines.provenance);
	expect(file.games).toEqual(timelines.games);
	expect(text.length).toBeLessThan(1_000);
	// The two phases are `trades` without its lone deaths (1–0).
	const [mid, late] = file.scores;
	const summed = mid.map((row, i) =>
		row.map((n, j) => n + (late[i]?.[j] ?? 0)),
	);
	const trades = plays.trades.map((row: number[], i: number) =>
		i === 0 ? [0, row[1]] : row,
	);
	expect(summed).toEqual(trades);
	// They are the fights of `fightRate` from 14:00 and from 25:00, but for
	// the few with a respawn inside, as in `trades`.
	const fights = (table: readonly (readonly number[])[]) =>
		table.flat().reduce((all, n) => all + n, 0);
	[mid, late].forEach((table, i) => {
		const rate = plays.fightRate[i + 1][0];
		expect(fights(table)).toBeLessThanOrEqual(rate);
		expect(fights(table)).toBeGreaterThan(rate - 5);
	});
});
