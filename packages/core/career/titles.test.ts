import { expect, it } from "vitest";
import type { Emitted } from "../server/dispatcher";
import { projectFacts } from "./projections";

// Every split won is a title (plan 27, D5; #1722): the fold tells the champion
// of each one, while the honours keep one a year, which the economy reads.

const career = { type: "career.created", team: "a" };
const split = (
	name: "winter" | "spring" | "summer",
	play: { type: string; grandFinal?: null } = { type: "singleElim" },
) => [
	{ id: `${name}-table`, name: { split: name }, play: { type: "roundRobin" } },
	{ id: `${name}-final`, name: { split: name }, play },
];
const season = (stages: object[]) => ({
	type: "season.created",
	year: 2026,
	competitions: [{ id: "league", stages }],
});
const game = (team: string, slot = 0) => ({
	type: "match.ended",
	winner: team,
	duration: 1500,
	players: Array.from({ length: 10 }, (_, i) => ({
		player: `${i < 5 ? "a" : "b"}${i % 5}`,
		team: i < 5 ? "a" : "b",
		champion: `c${i}`,
		rating: i === slot ? 90 : 60,
		participation: 5000,
		kills: 2,
		deaths: 1,
		assists: 3,
		gold: 9000,
		damage: 12000,
		vision: 20,
	})),
});
const series = (stage: string, winner: string, day: number) => ({
	type: "competition.seriesRecorded",
	competition: "league",
	stage,
	teams: ["a", "b"],
	score: winner === "a" ? [2, 1] : [0, 1],
	winner,
	day,
});
const finish = (stage: string, winner: string) => ({
	type: "competition.stageFinished",
	competition: "league",
	stage,
	standings: ["a", "b"].map((team) => ({
		team,
		rank: team === winner ? 1 : 2,
		seriesWins: team === winner ? 1 : 0,
		seriesLosses: team === winner ? 0 : 1,
	})),
});
/** A stage of one series that `team` wins. */
const stage = (id: string, team: string, day: number) => [
	game(team, team === "a" ? 0 : 5),
	series(id, team, day),
	finish(id, team),
];
const at = (facts: readonly Emitted[]) =>
	facts.map((fact, position) => ({ ...fact, position }));
const fold = (...facts: Emitted[]) => projectFacts(null, at(facts)).rows;

const year = [
	career,
	season([...split("winter"), ...split("summer")]),
	...stage("winter-table", "a", 3),
	...stage("winter-final", "b", 9),
	...stage("summer-table", "a", 20),
	...stage("summer-final", "a", 30),
];

it("gives the title of each split, with its final", () => {
	const { titles, honours } = fold(...year);
	expect(titles).toEqual([
		expect.objectContaining({
			year: 2026,
			competition: "league",
			split: "winter",
			stage: "winter-final",
			team: "b",
			runnerUp: "a",
			score: [1, 0],
			day: 9,
			mvp: expect.objectContaining({ player: "b0" }),
		}),
		expect.objectContaining({
			split: "summer",
			team: "a",
			runnerUp: "b",
			score: [2, 1],
			day: 30,
		}),
	]);
	// The year's champion, as before: only the last split's.
	expect(honours).toEqual([
		expect.objectContaining({ competition: "league", team: "a" }),
	]);
	expect(honours[0]?.mvp).toEqual(titles[1]?.mvp);
});

it("a split without a grand final gives no title, unless it ends the competition", () => {
	const noFinal = { type: "doubleElim", grandFinal: null } as const;
	const { titles } = fold(
		career,
		season([
			...split("spring", noFinal),
			...split("summer", { type: "roundRobin" }),
		]),
		...stage("spring-final", "a", 5),
		...stage("summer-final", "b", 9),
	);
	expect(titles).toEqual([
		expect.objectContaining({
			split: "summer",
			team: "b",
			runnerUp: null,
			score: null,
			mvp: null,
		}),
	]);
});

it("keeps who played in each split and how, in any batches of facts", () => {
	const { rosters, titles } = fold(...year);
	const of = (player: string) =>
		rosters
			.filter((row) => row.player === player)
			.map(({ split, games, wins, best, rating }) => ({
				split,
				games,
				wins,
				best,
				rating,
			}));
	expect(of("a0")).toEqual([
		{ split: "winter", games: 2, wins: 1, best: 1, rating: 150 },
		{ split: "summer", games: 2, wins: 2, best: 2, rating: 180 },
	]);
	expect(rosters[0]).toMatchObject({ kills: 4, deaths: 2, assists: 6 });
	let context: ReturnType<typeof projectFacts>["context"] = null;
	const one = at(year).flatMap((fact) => {
		const step = projectFacts(context && JSON.parse(JSON.stringify(context)), [
			fact,
		]);
		context = step.context;
		return step.rows.titles;
	});
	expect(one).toEqual(titles);
});

it("a competition without splits has one title, of no split", () => {
	const { titles } = fold(
		career,
		season([{ id: "final", play: { type: "singleElim" } }]),
		...stage("final", "a", 5),
	);
	expect(titles).toEqual([expect.objectContaining({ split: "", team: "a" })]);
});

it("tells the final only if the champion won its last series", () => {
	const { titles } = fold(
		career,
		season(split("summer")),
		game("b", 5),
		series("summer-final", "b", 9),
		finish("summer-final", "a"),
	);
	expect(titles).toEqual([
		expect.objectContaining({
			team: "a",
			runnerUp: null,
			score: null,
			mvp: null,
		}),
	]);
});
