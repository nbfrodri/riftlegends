import {
	quickDay,
	type RunningSeason,
} from "../../competition/quick-season.fixtures";
import { client, factsOf } from "../../competition/season.fixtures";
import { lazy } from "../../test/lazy";
import type { Career } from "../career";
import {
	fileOf,
	game,
	inPositions,
	LEAGUE,
	newsOf,
	opened,
	opening,
	YEAR,
} from "./news.fixtures";

// A whole small year with made-up results (plan 22; #2234): a split of eight
// clubs, its playoffs, and an international for all of them, so that every
// week of it can be read while the year goes on and once it is over.

const CLUBS = [
	...["forge", "shoal", "breakwater", "sunspoke"],
	...["nightjar", "switchyard", "longreach", "flintwake"],
];
const window = (startWeek: number, weeks: number, matchDays = 1) => ({
	...{ startWeek, weeks, matchDays, maxSeriesPerDay: 4 },
});
const rules = {
	verified: false,
	tiebreakerBestOf: 1,
	fearless: "hard",
	tiebreak: ["seriesWins", "draw"],
};
const format = {
	year: YEAR,
	seed: 42,
	teams: CLUBS.map((id, index) => ({
		...{ id, competition: LEAGUE, region: "region", rank: index + 1 },
	})),
	competitions: [
		{
			...{ id: LEAGUE, kind: "league", ...rules },
			stages: [
				{
					...{ id: "regular", window: window(0, 2, 5) },
					name: { split: "spring", stage: "regularSeason" },
					entrants: { kind: "fixed", teams: CLUBS },
					play: { type: "roundRobin", size: 8, rounds: 1, bestOf: 1 },
				},
				// Of those out of the playoffs, for nothing more.
				{
					...{ id: "seeding", window: window(3, 1) },
					name: { split: "spring", stage: "lowerSeeding" },
					entrants: { kind: "standing", stage: "regular", from: 7, to: 8 },
					play: { type: "singleElim", size: 2, bestOf: [1] },
				},
				{
					...{ id: "playoffs", window: window(3, 5) },
					name: { split: "spring", stage: "playoffs" },
					entrants: { kind: "standing", stage: "regular", from: 1, to: 6 },
					play: {
						...{ type: "doubleElim", size: 6, upper: [1, 1], lower: [1, 1, 1] },
						...{ drop: [[0, 0], [2]], lowerSeeds: [2] },
						...{ grandFinal: 1, reset: false },
					},
				},
			],
			slots: [
				{
					...{ to: "worlds", rule: "standing", stage: "playoffs" },
					...{ count: 6, cascade: "next" },
				},
				{
					...{ to: "worlds", rule: "standing", stage: "regular" },
					...{ count: 2, cascade: "next" },
				},
			],
		},
		{
			...{ id: "worlds", kind: "international", ...rules },
			stages: [
				{
					...{ id: "swiss", window: window(10, 3) },
					name: { stage: "swiss" },
					entrants: { kind: "qualified", competition: "worlds" },
					play: {
						...{ type: "swiss", size: 8, wins: 2, losses: 2 },
						...{ bestOf: 1, decisiveBestOf: 1, round1: "pots", avoid: [] },
					},
					draw: { pots: 4 },
				},
				{
					...{ id: "knockout", window: window(14, 4) },
					name: { stage: "knockout" },
					entrants: { kind: "standing", stage: "swiss", from: 1, to: 4 },
					play: { type: "singleElim", size: 4, bestOf: [1, 1] },
					draw: { tiers: [[1, 2, 3, 4]], meet: [], avoid: [] },
				},
			],
		},
	],
};

type Told = readonly { readonly type: string }[];
interface Day {
	readonly season: RunningSeason;
	readonly facts: Told;
}

/** The year after each of its days, with the facts of each one. */
export const smallYear = lazy((): readonly Day[] => {
	const core = client();
	const created = factsOf(core, "season.create", format);
	const { season } = core.state();
	if (!season) throw new Error("no season");
	// The year of the career that opens, with these formats. Its core plays the
	// series of the user's club too, so only the fact says which one it is.
	const start = opening.flatMap((fact) =>
		fact.type === "season.created"
			? created.map((one) =>
					one.type === fact.type ? { ...one, humanTeam: "forge" } : one,
				)
			: [fact],
	);
	const days: Day[] = [{ season, facts: start }];
	for (let next = quickDay(season); next; next = quickDay(next.season))
		days.push({
			season: next.season,
			facts: next.facts.flatMap((fact) =>
				fact.type === "competition.seriesRecorded"
					? [game(fact.teams as [string, string]), fact]
					: [fact],
			),
		});
	return days;
});

/** The career and its file after `days` of the year, or all of it. */
export function yearAt(days = smallYear().length) {
	const known = smallYear().slice(0, days);
	const { season } = known.at(-1) as Day;
	const career: Career = { ...opened, season: { ...opened.season, season } };
	const facts = inPositions(known.flatMap((day) => day.facts));
	return { career, file: fileOf(facts), facts };
}

/** The news of every week that is over in `year`. */
export function weeksOf({ career, file }: ReturnType<typeof yearAt>) {
	return (newsOf(career, file)?.weeks ?? []).map((at) => {
		const news = newsOf(career, file, at);
		if (!news) throw new Error("the week is not over");
		return news;
	});
}
