import type { PreviousSeason, StatSums } from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { derivePlayerStats, deriveTeamStats } from "./derive";
import {
	type PlayerSums,
	playerStatLines,
	previousLeaders,
	previousStats,
	statLeaders,
	type TeamSums,
	teamStatLines,
} from "./lines";
import { MIN_GAMES } from "./percentile";

// Plan 42, E6 (§3.6): the lines `career.stats`, `career.leaders` and the
// queries of the previous season answer, derived from their sums.

/** Sums of `games` games with `gold` gold, every other sum in proportion. */
const sumsOf = (games: number, gold: number): StatSums => ({
	games,
	wins: games - 1,
	seconds: games * 1_800,
	kills: games * 3,
	deaths: games * 2,
	assists: games * 5,
	gold,
	damage: games * 20_000,
	vision: games * 40,
	teamKills: games * 15,
	teamDeaths: games * 12,
	teamGold: games * 55_000,
	teamDamage: games * 80_000,
	csGames: games,
	csSeconds: games * 1_800,
	cs: games * 240,
	detailedGames: games,
	detailedSeconds: games * 1_800,
	damageTaken: games * 15_000,
	teamDamageTaken: games * 70_000,
	soloKills: 0,
	firstBloodKills: 0,
	firstBloodAssists: 0,
	wardGames: 0,
	wardSeconds: 0,
	wardsPlaced: 0,
	wardsCleared: 0,
	controlWards: 0,
	games10: games,
	goldDiff10: 0,
	csDiff10: 0,
	xpDiff10: 0,
	games15: games,
	goldDiff15: 0,
	csDiff15: 0,
	xpDiff15: 0,
});

const row = (
	player: string,
	games: number,
	gold: number,
	{
		league = "LCK",
		role = "mid",
	}: Partial<Pick<PlayerSums, "league" | "role">> = {},
): PlayerSums => ({ league, player, role, ...sumsOf(games, gold) });

/** Six LCK mids with 10 games, from the least gold to the most, and a rookie. */
const mids = [
	row("m1", 10, 100_000),
	row("m2", 10, 110_000),
	row("m3", 10, 120_000),
	row("m4", 10, 130_000),
	row("m5", 10, 140_000),
	row("m6", 10, 150_000),
	row("rookie", 3, 60_000),
];
const others = [
	row("t1", 10, 200_000, { role: "top" }),
	row("lec", 10, 90_000, { league: "LEC" }),
	row("m6", 4, 80_000, { league: "Worlds" }),
];

const lineOf = (
	lines: ReturnType<typeof playerStatLines>,
	player: string,
	league = "LCK",
) => {
	const line = lines.find((l) => l.player === player && l.league === league);
	if (!line) throw new Error(`no line of ${player} in ${league}`);
	return line;
};

const team = (id: string, games: number, league = "LCK"): TeamSums => ({
	league,
	team: id,
	games,
	wins: games - 1,
	seconds: games * 1_900,
	firstBloods: 1,
	firstTowers: 2,
	firstDragons: 3,
	heralds: 1,
	firstBarons: 2,
	dragons: 9,
	dragonsAgainst: 3,
	dragonGames: games,
	detailedGames: games,
});

describe("player stat lines (plan 42, E6)", () => {
	const lines = playerStatLines([...mids, ...others], new Set(["Worlds"]));

	it("give one line per player, league and role, with the derived stats", () => {
		expect(lines).toHaveLength(mids.length + others.length);
		for (const source of [...mids, ...others]) {
			const line = lineOf(lines, source.player, source.league);
			expect(line).toMatchObject({
				role: source.role,
				games: source.games,
				wins: source.wins,
			});
			const derived = derivePlayerStats(source);
			for (const [stat, { value, sample }] of Object.entries(derived))
				expect(line.stats[stat as keyof typeof derived]).toMatchObject({
					value,
					sample,
				});
		}
	});

	it("rank each player in the cohort of its role and league with the minimum (H1)", () => {
		expect(lineOf(lines, "m6").stats.gpm).toMatchObject({
			percentile: 100,
			cohort: 6,
		});
		expect(lineOf(lines, "m1").stats.gpm).toMatchObject({
			percentile: 0,
			cohort: 6,
		});
		expect(lineOf(lines, "m3").stats.gpm.percentile).toBe(40);
	});

	it("say why there is no percentile", () => {
		expect(lineOf(lines, "rookie").stats.gpm).toMatchObject({
			percentile: null,
			reason: "few-games",
		});
		// Alone in its role and league.
		expect(lineOf(lines, "t1").stats.gpm).toMatchObject({
			percentile: null,
			reason: "small-cohort",
			cohort: 1,
		});
		expect(lineOf(lines, "m1").stats.damageTakenShare).toMatchObject({
			percentile: null,
			reason: "neutral",
		});
		// No ward games: no figure.
		expect(lineOf(lines, "m1").stats.wpm).toMatchObject({
			value: null,
			percentile: null,
			reason: "no-data",
		});
		// Internationals are no league (P4).
		expect(lineOf(lines, "m6", "Worlds").stats.gpm).toMatchObject({
			percentile: null,
			reason: "international",
		});
		// A neutral stat or one with no figure keeps its own reason.
		expect(lineOf(lines, "m6", "Worlds").stats.damageTakenShare).toMatchObject({
			percentile: null,
			reason: "neutral",
		});
		expect(lineOf(lines, "m6", "Worlds").stats.wpm).toMatchObject({
			percentile: null,
			reason: "no-data",
		});
	});

	it("do not depend on the order of the rows", () => {
		const all = [...mids, ...others];
		fc.assert(
			fc.property(
				fc.shuffledSubarray(all, { minLength: all.length }),
				(rows) => {
					const shuffled = playerStatLines(rows, new Set(["Worlds"]));
					for (const line of lines)
						expect(lineOf(shuffled, line.player, line.league)).toEqual(line);
				},
			),
			{ numRuns: 30 },
		);
	});
});

describe("team stat lines", () => {
	it("give the derived team stats of each team", () => {
		const rows = [team("a", 10), team("b", 12, "LEC")];
		const lines = teamStatLines(rows);
		expect(lines).toHaveLength(2);
		for (const [i, line] of lines.entries()) {
			const source = rows[i];
			if (!source) throw new Error("no row");
			expect(line).toMatchObject({
				team: source.team,
				league: source.league,
				games: source.games,
				wins: source.wins,
			});
			expect(line.stats).toEqual(deriveTeamStats(source));
		}
	});
});

describe("leaders (H2)", () => {
	it("keep only the lines with the minimum of games", () => {
		const lines = playerStatLines([...mids, ...others]);
		const leaders = statLeaders(lines);
		expect(leaders.every(({ games }) => games >= MIN_GAMES)).toBe(true);
		expect(leaders.map(({ player }) => player)).not.toContain("rookie");
		expect(statLeaders(playerStatLines([mids[6] as PlayerSums]))).toEqual([]);
	});
});

const previous: PreviousSeason = {
	year: 2026,
	players: [...mids, ...others.slice(0, 2)],
	teams: [team("a", 10), team("b", 4), team("c", 12, "LEC")],
};

/** The ids of the lines of a leaders answer, players or teams. */
const idsOf = ({ lines }: ReturnType<typeof previousLeaders>) =>
	lines.map((line) => ("player" in line ? line.player : line.team));

describe("previous season (H3, H4)", () => {
	it("gives the lines of the players asked, ranked in their whole cohort", () => {
		const stats = previousStats(previous, ["m6", "rookie", "nobody"]);
		expect(stats.year).toBe(2026);
		expect(stats.lines.map(({ player }) => player)).toEqual(["m6", "rookie"]);
		expect(stats.lines[0]?.stats.gpm).toMatchObject({
			percentile: 100,
			cohort: 6,
		});
	});

	it("has no data when the career's copy has no previous season", () => {
		expect(previousStats(undefined, ["m6"])).toEqual({ year: null, lines: [] });
		expect(
			previousLeaders(undefined, { league: "LCK", view: "players" }),
		).toEqual({ year: null, view: "players", lines: [] });
	});

	it("gives the leaders of a league and role, or of every role", () => {
		const mid = previousLeaders(previous, {
			league: "LCK",
			role: "mid",
			view: "players",
		});
		expect(mid.year).toBe(2026);
		expect(idsOf(mid)).toEqual(["m1", "m2", "m3", "m4", "m5", "m6"]);
		const all = previousLeaders(previous, { league: "LCK", view: "players" });
		expect(idsOf(all)).toContain("t1");
		expect(idsOf(all)).not.toContain("lec");
	});

	it("gives the teams of a league with the minimum of games", () => {
		const teams = previousLeaders(previous, { league: "LCK", view: "teams" });
		expect(teams).toMatchObject({ year: 2026, view: "teams" });
		expect(idsOf(teams)).toEqual(["a"]);
	});
});
