import { expect, test } from "vitest";
import { baseAggregate, cleanNexusLine } from "./timeline-base.ts";
import { emptyPlayers } from "./timeline-players.ts";
import type { GameDigest, Team } from "./timelines.ts";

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
type Objective = GameDigest["objectives"][number];
const tower = (second: number, team: Team): Objective => [
	second,
	"tower",
	team,
];
const inhibitor = (second: number, team: Team): Objective => [
	second,
	"inhibitor",
	team,
];
const baron = (second: number, team: Team): Objective => [
	second,
	"baron",
	team,
];

test("lane towers per 100 games still on, in each minute from 14 to 25", () => {
	const { laneTowers } = baseAggregate([
		game({
			end: 1600,
			winner: 100,
			objectives: [
				// 13:59, before the first minute.
				tower(839, 100),
				// 14:00, the winner's.
				tower(840, 100),
				// Minute 15, the loser's.
				tower(900, 200),
				inhibitor(1000, 100),
				// 25:59 still counts; 26:00 is after the last minute.
				tower(1559, 100),
				tower(1560, 100),
			],
		}),
		// It reaches minute 20 (ends at 20:00) but not 21. Red wins.
		game({
			end: 1200,
			winner: 200,
			objectives: [tower(1000, 100), tower(1199, 200)],
		}),
		// It ends before minute 14: in no minute.
		game({ end: 800, objectives: [tower(700, 100)] }),
	]);
	const rows = laneTowers.minutes.map(
		({ minute, games, towers100, winner100 }) => [
			minute,
			games,
			towers100,
			winner100,
		],
	);
	expect(rows).toEqual([
		[14, 2, 50, 50],
		[15, 2, 50, 0],
		[16, 2, 50, 0],
		[17, 2, 0, 0],
		[18, 2, 0, 0],
		[19, 2, 50, 50],
		[20, 2, 0, 0],
		[21, 1, 0, 0],
		[22, 1, 0, 0],
		[23, 1, 0, 0],
		[24, 1, 0, 0],
		[25, 1, 100, 100],
	]);
});

test("the winner's towers before minutes 20, 22 and 25, as quartiles of the games that reach them", () => {
	const { laneTowers } = baseAggregate([
		// The loser's tower and the winner's at 25:00 do not count for minute 25.
		game({ end: 1500, objectives: [tower(600, 200), tower(1500, 100)] }),
		game({ end: 1500, objectives: [tower(1000, 100)] }),
		game({ end: 1500, objectives: [tower(1000, 100), tower(1300, 100)] }),
		game({
			end: 1500,
			winner: 200,
			objectives: [tower(1000, 200), tower(1300, 200), tower(1499, 200)],
		}),
		// It ends at 24:59: in minutes 20 and 22 only.
		game({
			end: 1499,
			objectives: [600, 700, 800, 900].map((second) => tower(second, 100)),
		}),
	]);
	expect(laneTowers.winner).toEqual([
		// 0, 1, 1, 1, 4
		{ minute: 20, games: 5, p25: 1, p50: 1, p75: 1 },
		// 0, 1, 2, 2, 4
		{ minute: 22, games: 5, p25: 1, p50: 2, p75: 2 },
		// 0, 1, 2, 3
		{ minute: 25, games: 4, p25: 0, p50: 1, p75: 2 },
	]);
});

test("a baron's team takes an inhibitor or wins within the 180 s of the buff", () => {
	const { baron: barons } = baseAggregate([
		// An inhibitor 180 s later counts; the game ends long after.
		game({
			end: 2000,
			objectives: [baron(1500, 100), inhibitor(1680, 100)],
		}),
		// An inhibitor before the baron does not count; the win 180 s later does.
		game({
			end: 1700,
			objectives: [inhibitor(1519, 100), baron(1520, 100)],
		}),
		// 181 s is too late for the inhibitor and for the win.
		game({
			end: 2381,
			winner: 200,
			objectives: [
				baron(1300, 100),
				inhibitor(1481, 100),
				baron(2200, 200),
				inhibitor(2250, 200),
			],
		}),
		// The loser's baron right before the end, and the winner's inhibitor.
		game({
			end: 2000,
			objectives: [baron(1900, 200), inhibitor(1950, 100)],
		}),
	]);
	expect(barons).toEqual({
		barons: 5,
		per100Games: 125,
		inhibitor: 2,
		inhibitorBp: 4000,
		win: 1,
		winBp: 2000,
	});
});

test("the nexus line by stretches: inhibitor to first tower, to second tower and to the nexus", () => {
	const games = [
		game({
			end: 1523,
			objectives: [inhibitor(1500, 100), tower(1509, 100), tower(1513, 100)],
		}),
		// The winner's last inhibitor counts.
		game({
			end: 1930,
			winner: 200,
			objectives: [
				inhibitor(1800, 200),
				inhibitor(1900, 200),
				tower(1910, 200),
				tower(1915, 200),
			],
		}),
		// Not a clean line: a baron in between, one tower, a loser's tower.
		game({
			objectives: [
				inhibitor(1900, 100),
				baron(1920, 100),
				tower(1940, 100),
				tower(1950, 100),
			],
		}),
		game({ objectives: [inhibitor(1900, 100), tower(1940, 100)] }),
		game({
			objectives: [inhibitor(1900, 100), tower(1940, 100), tower(1950, 200)],
		}),
		// Without an inhibitor of the winner.
		game({
			objectives: [inhibitor(1900, 200), tower(1910, 100), tower(1920, 100)],
		}),
	];
	expect(games.map(cleanNexusLine)).toEqual([
		[1500, 1509, 1513],
		[1900, 1910, 1915],
		null,
		null,
		null,
		null,
	]);
	expect(baseAggregate(games).nexusLine).toEqual({
		toFirstTower: { games: 2, p10: 9, p50: 9, p90: 10 },
		toSecondTower: { games: 2, p10: 4, p50: 4, p90: 5 },
		toNexus: { games: 2, p10: 10, p50: 10, p90: 15 },
	});
});

test("no games aggregate to zero without dividing by zero", () => {
	const { laneTowers, baron: barons, nexusLine } = baseAggregate([]);
	expect(laneTowers.minutes).toHaveLength(12);
	expect(
		laneTowers.minutes.every(
			({ games, towers100, winner100 }) => !games && !towers100 && !winner100,
		),
	).toBe(true);
	expect(laneTowers.winner.map(({ games, p50 }) => games + p50)).toEqual([
		0, 0, 0,
	]);
	expect(barons).toEqual({
		barons: 0,
		per100Games: 0,
		inhibitor: 0,
		inhibitorBp: 0,
		win: 0,
		winBp: 0,
	});
	expect(nexusLine.toNexus).toEqual({ games: 0, p10: 0, p50: 0, p90: 0 });
});
