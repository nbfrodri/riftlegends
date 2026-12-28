import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { packagedDraftContent } from "../content";
import type { Fact } from "../server/dispatcher";
import { careerCore, playToTheEnd } from "./career.fixtures";
import {
	PROJECTED_FACTS,
	type ProjectionContext,
	type Projections,
	projectFacts,
} from "./projections";

// Plan 13, R1 (#731): honours, player stats per season and head-to-head are
// a fold of the career's facts. The store adds each command's rows to its
// tables; here, what one fold gives.

let position = 0;
const fact = (type: string, body: object): Fact => ({
	type,
	position: position++,
	...body,
});

const careerStarted = fact("career.created", { team: "t1" });
const created = fact("season.created", {
	year: 2026,
	humanTeam: "t1",
	competitions: [
		{ id: "lck", stages: [{ id: "split" }, { id: "playoffs" }] },
		{ id: "msi", stages: [{ id: "bracket" }] },
	],
});

const finished = (competition: string, stage: string, teams: string[]) =>
	fact("competition.stageFinished", {
		competition,
		stage,
		standings: teams.map((team, index) => ({ team, rank: index + 1 })),
	});

const line = (
	player: string,
	team: string,
	champion: string,
	stats: Partial<Record<string, number>> = {},
) => ({
	player,
	team,
	champion,
	kills: 2,
	deaths: 1,
	assists: 3,
	gold: 9000,
	damage: 15000,
	participation: 6000,
	vision: 30,
	rating: 70,
	...stats,
});

const ended = (winner: string, duration: number, players: object[]) =>
	fact("match.ended", { game: 0, winner, duration, players, decisive: [] });

const recorded = (
	teams: [string, string],
	score: [number, number],
	competition = "lck",
) =>
	fact("competition.seriesRecorded", {
		competition,
		stage: "split",
		day: 0,
		round: 0,
		teams,
		score,
		winner: score[0] > score[1] ? teams[0] : teams[1],
		tiebreaker: false,
	});

/** The rows of `batches` added up by key, as the store's tables do. */
function merged(batches: readonly Projections[]) {
	const add = <T extends Record<string, unknown>>(
		rows: readonly T[],
		keys: readonly (keyof T & string)[],
	) => {
		const sums = new Map<string, Record<string, unknown>>();
		for (const row of rows) {
			const key = JSON.stringify(keys.map((k) => row[k]));
			const before = sums.get(key);
			const next: Record<string, unknown> = { ...row };
			if (before)
				for (const [field, value] of Object.entries(row))
					if (!keys.includes(field) && typeof value === "number")
						next[field] = Number(before[field]) + value;
			sums.set(key, next);
		}
		return [...sums.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
	};
	const all = <K extends keyof Projections>(k: K) =>
		batches.flatMap((rows) => rows[k] as Projections[K][number][]);
	return {
		weeks: all("weeks"),
		honours: all("honours"),
		placings: all("placings"),
		moves: all("moves"),
		rosters: add(all("rosters"), [
			"year",
			"competition",
			"team",
			"player",
			"role",
		]),
		rankingSeries: all("rankingSeries"),
		rankingWeeks: all("rankingWeeks"),
		trajectory: all("trajectory"),
		managers: all("managers"),
		players: add(all("players"), [
			"year",
			"competition",
			"player",
			"role",
			"champion",
		]),
		teams: add(all("teams"), ["year", "competition", "team"]),
		headToHead: add(
			all("headToHead").map(({ year, teams, series, games }) => ({
				year,
				teams: teams.join(" "),
				seriesA: series[0],
				seriesB: series[1],
				gamesA: games[0],
				gamesB: games[1],
			})),
			["year", "teams"],
		),
	};
}

describe("projections of the career's facts (R1)", () => {
	it("crowns the first of the last stage of each competition", () => {
		const { context, rows } = projectFacts(null, [
			careerStarted,
			created,
			finished("lck", "split", ["gen", "t1"]),
			finished("lck", "playoffs", ["t1", "gen"]),
			finished("msi", "bracket", ["blg", "t1"]),
		]);
		expect(rows.honours).toMatchObject([
			{ year: 2026, competition: "lck", team: "t1" },
			{ year: 2026, competition: "msi", team: "blg" },
		]);
		expect(context).toMatchObject({
			team: "t1",
			day: 0,
			year: 2026,
			finals: { lck: "playoffs", msi: "bracket" },
		});
	});

	it("adds up each player's games per competition, role and champion", () => {
		const { rows } = projectFacts(null, [
			careerStarted,
			created,
			ended("t1", 1800, [
				line("faker", "t1", "ahri"),
				line("chovy", "gen", "azir"),
			]),
			ended("gen", 2100, [
				line("faker", "t1", "ahri", { kills: 0, deaths: 4, rating: 40 }),
				line("chovy", "gen", "azir", { kills: 7 }),
			]),
			recorded(["t1", "gen"], [1, 1]),
			ended("t1", 1500, [line("faker", "t1", "sylas")]),
			recorded(["t1", "gen"], [1, 0]),
		]);
		expect(rows.players).toEqual([
			expect.objectContaining({
				year: 2026,
				competition: "lck",
				player: "faker",
				// Games without their ten lines give no role (J3 needs all ten).
				role: "",
				champion: "ahri",
				games: 2,
				wins: 1,
				kills: 2,
				deaths: 5,
				assists: 6,
				gold: 18000,
				damage: 30000,
				participation: 12000,
				vision: 60,
				rating: 110,
				seconds: 3900,
				// Faker's kills are his team's: no one else played for t1.
				teamKills: 2,
				detailedGames: 0,
			}),
			expect.objectContaining({
				player: "chovy",
				role: "",
				champion: "azir",
				games: 2,
				wins: 1,
				kills: 9,
			}),
			expect.objectContaining({
				player: "faker",
				champion: "sylas",
				games: 1,
				wins: 1,
				seconds: 1500,
			}),
		]);
		expect(rows.teams).toEqual([
			expect.objectContaining({
				year: 2026,
				competition: "lck",
				team: "t1",
				games: 3,
				wins: 2,
				seconds: 5400,
			}),
			expect.objectContaining({ team: "gen", games: 2, wins: 1 }),
		]);
	});

	it("counts each game in the competition of the series recorded after it (J2)", () => {
		const { rows } = projectFacts(null, [
			careerStarted,
			created,
			ended("t1", 1800, [line("faker", "t1", "ahri")]),
			recorded(["t1", "gen"], [1, 0], "lck"),
			ended("t1", 1600, [line("faker", "t1", "ahri")]),
			ended("t1", 1700, [line("faker", "t1", "ahri")]),
			recorded(["t1", "blg"], [2, 0], "msi"),
		]);
		expect(
			rows.players.map(({ competition, games }) => [competition, games]),
		).toEqual([
			["lck", 1],
			["msi", 2],
		]);
		expect(
			rows.teams.map(({ competition, games }) => [competition, games]),
		).toEqual([
			["lck", 1],
			["msi", 2],
		]);
	});

	it("discards unrecorded games when a new season starts", () => {
		const { context } = projectFacts(null, [
			careerStarted,
			created,
			ended("t1", 1800, [line("faker", "t1", "ahri")]),
		]);
		const { rows } = projectFacts(context, [
			fact("season.created", {
				year: 2027,
				humanTeam: "t1",
				competitions: [{ id: "lck", stages: [{ id: "split" }] }],
			}),
			ended("t1", 1600, [line("faker", "t1", "ahri")]),
			recorded(["t1", "gen"], [1, 0]),
		]);
		const totals = { year: 2027, competition: "lck", games: 1, seconds: 1600 };
		expect(rows.players).toEqual([
			expect.objectContaining({ ...totals, player: "faker" }),
		]);
		expect(rows.teams).toEqual([
			expect.objectContaining({ ...totals, team: "t1" }),
		]);
	});

	it("gives the same rows across commands without mutating their context (J1)", async () => {
		const games = (winner: string, competition: string) => [
			ended(winner, 1800, [
				line("faker", "t1", "ahri"),
				line("chovy", "gen", "azir", { kills: 5 }),
			]),
			ended(winner, 2000, [
				line("faker", "t1", "sylas"),
				line("chovy", "gen", "azir"),
			]),
			recorded(["t1", "gen"], winner === "t1" ? [2, 0] : [0, 2], competition),
		];
		const facts = [
			careerStarted,
			created,
			...games("t1", "lck"),
			fact("market.transferred", { player: "sub", from: "t1", to: "gen" }),
			...games("gen", "msi"),
			...games("gen", "lck"),
			finished("lck", "playoffs", ["gen", "t1"]),
		];
		const whole = projectFacts(null, facts).rows;
		const checkCuts = (cuts: readonly number[]) => {
			const bounds = [0, ...[...cuts].sort((a, b) => a - b), facts.length];
			let context: ProjectionContext | null = null;
			const batches: Projections[] = [];
			for (let i = 1; i < bounds.length; i++) {
				const before = structuredClone(context);
				const next = projectFacts(
					context,
					facts.slice(bounds[i - 1], bounds[i]),
				);
				expect(context).toEqual(before);
				context = next.context;
				batches.push(next.rows);
			}
			expect(merged(batches)).toEqual(merged([whole]));
		};
		// Cut between games and immediately before the series is recorded.
		checkCuts([3, 4]);
		await fc.assert(
			fc.property(
				fc.uniqueArray(fc.integer({ min: 1, max: facts.length - 1 }), {
					maxLength: facts.length,
				}),
				checkCuts,
			),
		);
	});

	it("keeps one head-to-head per pair of teams, whatever their order", () => {
		const { rows } = projectFacts(null, [
			careerStarted,
			created,
			recorded(["t1", "gen"], [2, 1]),
			recorded(["gen", "t1"], [3, 0]),
			recorded(["t1", "hle"], [0, 2]),
		]);
		expect(rows.headToHead).toEqual([
			{ year: 2026, teams: ["gen", "t1"], series: [1, 1], games: [4, 2] },
			{ year: 2026, teams: ["hle", "t1"], series: [1, 0], games: [2, 0] },
		]);
	});

	it("goes on from the context of the facts before", () => {
		const first = projectFacts(null, [careerStarted, created]);
		const { rows } = projectFacts(first.context, [
			finished("msi", "bracket", ["t1"]),
			recorded(["t1", "gen"], [1, 0]),
		]);
		expect(rows.honours).toMatchObject([
			{ year: 2026, competition: "msi", team: "t1" },
		]);
		expect(rows.headToHead[0]?.year).toBe(2026);
	});

	it("ignores the facts it does not project", () => {
		const { context, rows } = projectFacts(null, [
			fact("career.created", { team: "t1" }),
			fact("draft.picked", { team: "t1", champion: "ahri" }),
		]);
		// `career.created` is projected since #1103: the club waits for its season.
		expect(context).toEqual({
			team: "t1",
			day: 0,
			year: null,
			finals: {},
			splits: {},
			candidates: {},
			mail: expect.objectContaining({ threads: [] }),
		});
		expect(rows).toEqual({
			honours: [],
			titles: [],
			placings: [],
			rosters: [],
			moves: [],
			players: [],
			teams: [],
			headToHead: [],
			trajectory: [],
			weeks: [],
			mail: [],
			managers: [],
			rankingSeries: [],
			rankingWeeks: [],
		});
	});

	// A quick-draft series belongs to no season, and so to no projection.
	it("ignores the results outside a season, like a quick draft (J7)", () => {
		const { context, rows } = projectFacts(null, [
			ended("t1", 1800, [line("faker", "t1", "ahri")]),
			recorded(["t1", "gen"], [2, 0]),
			finished("lck", "playoffs", ["t1"]),
		]);
		expect(context).toBeNull();
		expect(rows).toEqual({
			honours: [],
			titles: [],
			placings: [],
			rosters: [],
			moves: [],
			players: [],
			teams: [],
			headToHead: [],
			trajectory: [],
			weeks: [],
			mail: [],
			managers: [],
			rankingSeries: [],
			rankingWeeks: [],
		});
	});

	it("matches the season it projects, played to its end", () => {
		const career = careerCore();
		const facts = [
			...career.send("career.create", {
				team: "forge",
				content: "fictional",
				seed: 3,
			}),
			...playToTheEnd(career, "forge"),
		] as Fact[];
		const { rows } = projectFacts(null, facts);

		const overview = career.query("season.overview", {}) as {
			year: number;
			competitions: { id: string; champion?: string }[];
		};
		const byCompetition = (
			a: { competition: string },
			b: { competition: string },
		) => a.competition.localeCompare(b.competition);
		const champions = overview.competitions.map(({ id, champion }) => ({
			year: overview.year,
			competition: id,
			team: champion,
		}));
		expect([...rows.honours].sort(byCompetition)).toMatchObject(
			champions.sort(byCompetition),
		);
		expect(rows.honours.length).toBeGreaterThan(0);
		expect(rows.honours[0]?.mvp?.team).toBe(rows.honours[0]?.team);
		const records = facts.filter(
			({ type }) => type === "competition.seriesRecorded",
		);
		const games = facts.filter(({ type }) => type === "match.ended");
		const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
		expect(sum(rows.rosters.map((r) => r.best))).toBe(games.length);
		expect(sum(rows.headToHead.map(({ series: [a, b] }) => a + b))).toBe(
			records.length,
		);
		expect(sum(rows.players.map(({ games }) => games))).toBe(games.length * 10);
		expect(sum(rows.players.map(({ wins }) => wins))).toBe(games.length * 5);
		expect(sum(rows.teams.map(({ games }) => games))).toBe(games.length * 2);
		// The role of each line is its player's roster slot: the order of the
		// lines in a real `match.ended` matches ROLES (J3).
		const slot = new Map(
			packagedDraftContent.players.map(({ id, role }) => [id, role]),
		);
		expect(rows.players.length).toBeGreaterThan(0);
		for (const { player, role } of rows.players)
			expect({ player, role }).toEqual({ player, role: slot.get(player) });
		// Each game counts in the competition of its series (J2), AI or user's.
		for (const { id } of overview.competitions) {
			const played = sum(
				records
					.filter(
						(record) =>
							(record as unknown as { competition: string }).competition === id,
					)
					.map((record) => {
						const { score } = record as unknown as { score: number[] };
						return sum(score);
					}),
			);
			expect(
				sum(
					rows.players
						.filter(({ competition }) => competition === id)
						.map(({ games }) => games),
				),
			).toBe(played * 10);
		}

		// The store reads only the facts that change a projection.
		expect(
			projectFacts(
				null,
				facts.filter(({ type }) =>
					(PROJECTED_FACTS as readonly string[]).includes(type),
				),
			),
		).toEqual(projectFacts(null, facts));
	}, 60_000);
});
