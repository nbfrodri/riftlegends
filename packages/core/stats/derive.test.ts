import {
	PLAYER_STATS,
	type StatSums,
	TEAM_STATS,
	type TeamStatSums,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { derivePlayerStats, deriveTeamStats } from "./derive";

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

/** Only games from before the detailed fields (R2): every detailed sum is 0. */
const oldGamesOnly: StatSums = {
	...sums,
	csGames: 0,
	csSeconds: 0,
	cs: 0,
	detailedGames: 0,
	detailedSeconds: 0,
	wardGames: 0,
	wardSeconds: 0,
	damageTaken: 0,
	teamDamageTaken: 0,
	soloKills: 0,
	firstBloodKills: 0,
	firstBloodAssists: 0,
	wardsPlaced: 0,
	wardsCleared: 0,
	controlWards: 0,
	games10: 0,
	goldDiff10: 0,
	csDiff10: 0,
	xpDiff10: 0,
	games15: 0,
	goldDiff15: 0,
	csDiff15: 0,
	xpDiff15: 0,
};

const values = (stats: Record<string, { value: number | null }>) =>
	Object.fromEntries(Object.entries(stats).map(([id, s]) => [id, s.value]));

describe("derivePlayerStats (P1)", () => {
	it("gives each stat of §3.4 as a whole number in its scale", () => {
		expect(values(derivePlayerStats(sums))).toEqual({
			// Per game: gold and experience whole, CS in tenths. -17.5 and -37.5
			// are ties, so they go to the even neighbour.
			gd10: -150,
			csd10: -18,
			xpd10: -38,
			gd15: 357,
			csd15: 30,
			xpd15: 114,
			// Per minute, in tenths; CS over the games that know it.
			gpm: 4_000,
			cspm: 89,
			dpm: 6_667,
			vspm: 13,
			// Wards per minute in hundredths (user decision, 10-12): 37.5
			// and 12.5 are ties.
			wpm: 38,
			wcpm: 12,
			cwpm: 8,
			// Solo kills per game in hundredths (37.5, a tie).
			soloKillsPerGame: 38,
			// Shares and rates per 10,000.
			goldShare: 2_182,
			damageShare: 2_500,
			damageTakenShare: 2_143,
			killParticipation: 5_333,
			deathShare: 1_667,
			firstBloodRate: 3_750,
			// KDA in tenths; solo kills as a plain total.
			kda: 40,
			soloKills: 3,
		});
	});

	it("rounds a tie half to even, up and down", () => {
		const derive = (goldDiff10: number) =>
			derivePlayerStats({ ...sums, games10: 4, goldDiff10 }).gd10.value;
		expect([derive(10), derive(14), derive(-10), derive(-14)]).toEqual([
			2, 4, -2, -4,
		]);
	});

	it("gives the games each stat is measured over as its sample", () => {
		const stats = derivePlayerStats(sums);
		expect([
			stats.gd10.sample,
			stats.gd15.sample,
			stats.gpm.sample,
			stats.cspm.sample,
			stats.firstBloodRate.sample,
		]).toEqual([8, 7, 10, 9, 8]);
	});

	it("gives no figure, never 0, when a divisor is 0", () => {
		const stats = derivePlayerStats({ ...sums, teamKills: 0, teamGold: 0 });
		expect(stats.killParticipation.value).toBeNull();
		expect(stats.goldShare.value).toBeNull();
	});

	it("gives no figure at all without games", () => {
		const empty = Object.fromEntries(
			Object.keys(sums).map((key) => [key, 0]),
		) as unknown as StatSums;
		expect(
			Object.values(derivePlayerStats(empty)).filter(
				(stat) => stat.value !== null,
			),
		).toEqual([]);
	});
});

describe("KDA (P2)", () => {
	it("divides by 1 when the player never died", () => {
		expect(derivePlayerStats({ ...sums, deaths: 0 }).kda.value).toBe(800);
	});
});

describe("detailed and early stats (P3)", () => {
	it("divides the early marks by their own games", () => {
		const stats = derivePlayerStats({
			...sums,
			games10: 2,
			goldDiff10: 600,
			games15: 1,
			goldDiff15: 900,
		});
		expect([stats.gd10.value, stats.gd15.value]).toEqual([300, 900]);
	});

	it("gives no early or detailed figure when only old games count", () => {
		const stats = derivePlayerStats(oldGamesOnly);
		const missing = Object.entries(stats)
			.filter(([, stat]) => stat.value === null)
			.map(([id]) => id)
			.sort();
		expect(missing).toEqual(
			[
				"gd10",
				"csd10",
				"xpd10",
				"gd15",
				"csd15",
				"xpd15",
				"cspm",
				"damageTakenShare",
				"soloKills",
				"soloKillsPerGame",
				"firstBloodRate",
				"wpm",
				"wcpm",
				"cwpm",
			].sort(),
		);
	});
});

describe("CS apart from the timeline stats (R7)", () => {
	it("gives CSPM in LPL, which has CS but no timeline", () => {
		const lpl = { ...oldGamesOnly, csGames: 10, csSeconds: 18_000, cs: 3_000 };
		const stats = derivePlayerStats(lpl);
		expect(stats.cspm).toEqual({ value: 100, sample: 10 });
		expect([stats.wpm.value, stats.firstBloodRate.value]).toEqual([null, null]);
	});
});

describe("wards apart from the other detail (#1374)", () => {
	it("gives no ward figure, never 0, for detailed games without ward data", () => {
		const simulated = {
			...sums,
			wardGames: 0,
			wardSeconds: 0,
			wardsPlaced: 0,
			wardsCleared: 0,
			controlWards: 0,
		};
		const stats = derivePlayerStats(simulated);
		for (const stat of [stats.wpm, stats.wcpm, stats.cwpm])
			expect(stat).toEqual({ value: null, sample: 0 });
		expect(stats.firstBloodRate.value).not.toBeNull();
	});

	it("divides the wards by the games that have them", () => {
		const half = { ...sums, wardGames: 4, wardSeconds: 7_200 };
		expect(derivePlayerStats(half).wpm).toEqual({ value: 75, sample: 4 });
	});
});

describe("PLAYER_STATS", () => {
	it("keeps percentages per 10,000 and the rest in plain scales", () => {
		expect([
			PLAYER_STATS.wpm.scale,
			PLAYER_STATS.cspm.scale,
			PLAYER_STATS.soloKillsPerGame.scale,
			PLAYER_STATS.firstBloodRate.scale,
		]).toEqual([100, 10, 100, 10_000]);
	});

	it("only deaths share is better low and damage taken share is neutral", () => {
		const by = (better: string) =>
			Object.entries(PLAYER_STATS)
				.filter(([, stat]) => stat.better === better)
				.map(([id]) => id);
		expect(by("low")).toEqual(["deathShare"]);
		expect(by("neutral")).toEqual(["damageTakenShare"]);
	});

	it("names the same stats derivePlayerStats gives", () => {
		expect(Object.keys(derivePlayerStats(sums)).sort()).toEqual(
			Object.keys(PLAYER_STATS).sort(),
		);
	});
});

describe("deriveTeamStats (P1)", () => {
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

	it("gives the firsts over detailed games, dragon control and duration", () => {
		expect(values(deriveTeamStats(team))).toEqual({
			firstBloodRate: 6_250,
			firstTowerRate: 5_000,
			firstDragonRate: 7_500,
			heraldRate: 3_750,
			firstBaronRate: 6_250,
			dragonControl: 6_111,
			averageDuration: 1_800,
		});
	});

	it("measures dragon control over the games that know the dragons", () => {
		expect(deriveTeamStats(team).dragonControl.sample).toBe(9);
		expect(
			deriveTeamStats({
				...team,
				dragonGames: 0,
				dragons: 0,
				dragonsAgainst: 0,
			}).dragonControl,
		).toEqual({ value: null, sample: 0 });
	});

	it("gives no figure when a divisor is 0", () => {
		const stats = deriveTeamStats({
			...team,
			detailedGames: 0,
			firstBloods: 0,
			firstTowers: 0,
			firstDragons: 0,
			heralds: 0,
			firstBarons: 0,
			dragons: 0,
			dragonsAgainst: 0,
			dragonGames: 0,
		});
		expect(
			Object.entries(stats)
				.filter(([, stat]) => stat.value !== null)
				.map(([id]) => id),
		).toEqual(["averageDuration"]);
	});

	it("names the same stats deriveTeamStats gives, duration being neutral", () => {
		expect(Object.keys(deriveTeamStats(team)).sort()).toEqual(
			Object.keys(TEAM_STATS).sort(),
		);
		expect(TEAM_STATS.averageDuration.better).toBe("neutral");
	});
});
