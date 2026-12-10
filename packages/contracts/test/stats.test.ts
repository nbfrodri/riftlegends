import { describe, expect, it } from "vitest";
import {
	type StatSums,
	statSums,
	type TeamStatSums,
	teamStatSums,
} from "../stats";

const sums: StatSums = {
	games: 10,
	wins: 6,
	seconds: 18_000,
	kills: 30,
	deaths: 20,
	assists: 50,
	gold: 120_000,
	damage: 200_000,
	vision: 400,
	teamKills: 150,
	teamDeaths: 120,
	teamGold: 550_000,
	teamDamage: 800_000,
	csGames: 9,
	csSeconds: 16_200,
	cs: 2_400,
	detailedGames: 8,
	detailedSeconds: 14_400,
	wardGames: 8,
	wardSeconds: 14_400,
	damageTaken: 150_000,
	teamDamageTaken: 700_000,
	soloKills: 3,
	firstBloodKills: 1,
	firstBloodAssists: 2,
	wardsPlaced: 90,
	wardsCleared: 30,
	controlWards: 20,
	games10: 8,
	goldDiff10: -1_200,
	csDiff10: -14,
	xpDiff10: -300,
	games15: 7,
	goldDiff15: 2_500,
	csDiff15: 21,
	xpDiff15: 800,
};

const team: TeamStatSums = {
	games: 10,
	wins: 6,
	seconds: 18_000,
	firstBloods: 5,
	firstTowers: 4,
	firstDragons: 6,
	heralds: 3,
	firstBarons: 5,
	dragons: 22,
	dragonsAgainst: 14,
	dragonGames: 9,
	detailedGames: 8,
};

describe("statSums (C2)", () => {
	it("accepts whole sums, with signed lane differences", () => {
		expect(statSums.parse(sums)).toEqual(sums);
	});

	it.each(["kills", "gold", "cs", "wardsPlaced"] as const)(
		"rejects a negative %s",
		(key) => {
			expect(statSums.safeParse({ ...sums, [key]: -1 }).success).toBe(false);
		},
	);

	it("rejects a fraction", () => {
		expect(statSums.safeParse({ ...sums, damage: 1.5 }).success).toBe(false);
	});

	it("rejects more games at 15 minutes than games", () => {
		expect(
			statSums.safeParse({ ...sums, games10: 11, games15: 11 }).success,
		).toBe(false);
	});

	it.each([
		["wins", { wins: 11 }],
		["detailed games", { detailedGames: 11 }],
		["games with CS", { csGames: 11 }],
		["seconds with CS", { csSeconds: 18_001 }],
		["games at 10 minutes than detailed games", { games10: 9, games15: 7 }],
		["games at 15 than at 10", { games10: 6 }],
		["detailed seconds", { detailedSeconds: 18_001 }],
		["games with wards than detailed games", { wardGames: 9 }],
		["seconds with wards than detailed seconds", { wardSeconds: 14_401 }],
	] as const)("rejects more %s than it can have", (_, change) => {
		expect(statSums.safeParse({ ...sums, ...change }).success).toBe(false);
	});

	it("rejects an unknown key", () => {
		expect(statSums.safeParse({ ...sums, pentakills: 1 }).success).toBe(false);
	});
});

describe("teamStatSums (C2)", () => {
	it("accepts whole, non-negative sums", () => {
		expect(teamStatSums.parse(team)).toEqual(team);
	});

	it("rejects a negative count", () => {
		expect(teamStatSums.safeParse({ ...team, dragons: -1 }).success).toBe(
			false,
		);
	});

	it.each([
		["wins", { wins: 11 }],
		["detailed games", { detailedGames: 11 }],
		["first towers", { firstTowers: 9 }],
		["games with dragons", { dragonGames: 11 }],
	] as const)("rejects more %s than it can have", (_, change) => {
		expect(teamStatSums.safeParse({ ...team, ...change }).success).toBe(false);
	});
});
