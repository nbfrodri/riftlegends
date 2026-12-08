import { describe, expect, it } from "vitest";
import type { Fact } from "../server/dispatcher";
import { careerCore, playToTheEnd } from "./career.fixtures";
import { PROJECTED_FACTS, projectFacts } from "./projections";

// Plan 13, R1 (#731): honours, player stats per season and head-to-head are
// a fold of the career's facts. The store adds each command's rows to its
// tables; here, what one fold gives.

let position = 0;
const fact = (type: string, body: object): Fact => ({
	type,
	position: position++,
	...body,
});

const created = fact("season.created", {
	year: 2026,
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

const recorded = (teams: [string, string], score: [number, number]) =>
	fact("competition.seriesRecorded", {
		competition: "lck",
		stage: "split",
		day: 0,
		round: 0,
		teams,
		score,
		winner: score[0] > score[1] ? teams[0] : teams[1],
		tiebreaker: false,
	});

describe("projections of the career's facts (R1)", () => {
	it("crowns the first of the last stage of each competition", () => {
		const { context, rows } = projectFacts(null, [
			created,
			finished("lck", "split", ["gen", "t1"]),
			finished("lck", "playoffs", ["t1", "gen"]),
			finished("msi", "bracket", ["blg", "t1"]),
		]);
		expect(rows.honours).toEqual([
			{ year: 2026, competition: "lck", team: "t1" },
			{ year: 2026, competition: "msi", team: "blg" },
		]);
		expect(context).toEqual({
			team: null,
			day: 0,
			year: 2026,
			finals: { lck: "playoffs", msi: "bracket" },
		});
	});

	it("adds up each player's games with each champion in the season", () => {
		const { rows } = projectFacts(null, [
			created,
			ended("t1", 1800, [
				line("faker", "t1", "ahri"),
				line("chovy", "gen", "azir"),
			]),
			ended("gen", 2100, [
				line("faker", "t1", "ahri", { kills: 0, deaths: 4, rating: 40 }),
				line("chovy", "gen", "azir", { kills: 7 }),
			]),
			ended("t1", 1500, [line("faker", "t1", "sylas")]),
		]);
		expect(rows.players).toEqual([
			{
				year: 2026,
				player: "faker",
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
			},
			expect.objectContaining({
				player: "chovy",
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
	});

	it("keeps one head-to-head per pair of teams, whatever their order", () => {
		const { rows } = projectFacts(null, [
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
		const first = projectFacts(null, [created]);
		const { rows } = projectFacts(first.context, [
			finished("msi", "bracket", ["t1"]),
			recorded(["t1", "gen"], [1, 0]),
		]);
		expect(rows.honours).toEqual([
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
		expect(context).toEqual({ team: "t1", day: 0, year: null, finals: {} });
		expect(rows).toEqual({
			honours: [],
			players: [],
			headToHead: [],
			trajectory: [],
		});
	});

	// A quick-draft series belongs to no season, and so to no projection.
	it("ignores the results outside a season", () => {
		const { context, rows } = projectFacts(null, [
			ended("t1", 1800, [line("faker", "t1", "ahri")]),
			recorded(["t1", "gen"], [2, 0]),
			finished("lck", "playoffs", ["t1"]),
		]);
		expect(context).toBeNull();
		expect(rows).toEqual({
			honours: [],
			players: [],
			headToHead: [],
			trajectory: [],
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
		expect([...rows.honours].sort(byCompetition)).toEqual(
			champions.sort(byCompetition),
		);
		expect(rows.honours.length).toBeGreaterThan(0);
		const records = facts.filter(
			({ type }) => type === "competition.seriesRecorded",
		);
		const games = facts.filter(({ type }) => type === "match.ended");
		const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
		expect(sum(rows.headToHead.map(({ series: [a, b] }) => a + b))).toBe(
			records.length,
		);
		expect(sum(rows.players.map(({ games }) => games))).toBe(games.length * 10);
		expect(sum(rows.players.map(({ wins }) => wins))).toBe(games.length * 5);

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
