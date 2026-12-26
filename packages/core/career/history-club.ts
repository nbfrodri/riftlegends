import type {
	CareerTeamHistory,
	HistoryPerson,
	HistoryResult,
	HonourCompetition,
	RealHonours,
} from "@rift-legends/contracts";
import type { RunningSeason } from "../competition/handlers";
import { honourPoints } from "../players/popularity";
import type { Career } from "./career";
import type { Placing, Title } from "./history";
import {
	careerNames,
	coachesOf,
	fiveOf,
	type Names,
	realSquad,
	squadOf,
} from "./history-people";
import { type HistoryRows, realTitle, toldTitle } from "./history-titles";
import { finalPlacings } from "./placings";
import { firstSeasonOf } from "./player-record";

// A club year by year (plan 27, H3; #1722).

type Told = ReturnType<typeof realTitle>;

/** What `told` was for the finalist asked about, with the other one apart. */
function resultOf(
	told: Told,
	side: "champion" | "runnerUp",
): HistoryResult | undefined {
	const { champion, runnerUp, score: _score, ...title } = told;
	const own = side === "champion" ? champion : runnerUp;
	const rival = side === "champion" ? runnerUp : champion;
	return own ? { ...title, ...own, rival } : undefined;
}

export const careerResults = (
	season: Pick<RunningSeason, "graph">,
	titles: readonly Title[],
	side: "champion" | "runnerUp",
) =>
	titles.flatMap((title) => {
		const told = toldTitle(season, title);
		return (told && resultOf(told, side)) ?? [];
	});

export const realResults = (
	competitions: readonly HonourCompetition[],
	side: "champion" | "runnerUp",
) =>
	competitions.flatMap(
		(competition) => resultOf(realTitle(competition), side) ?? [],
	);

/** The place of `team` in its league over the year, all its splits together. */
export function leaguePlace(
	{ graph }: Pick<RunningSeason, "graph">,
	placings: readonly Placing[],
	year: number,
	team: string,
) {
	const league = placings.find(
		(row) =>
			row.year === year &&
			row.team === team &&
			graph.leagues.has(row.competition),
	)?.competition;
	if (league === undefined) return null;
	const place = finalPlacings(graph, placings, year, league).find(
		(row) => row.team === team,
	);
	return place ? { from: place.from, to: place.to } : null;
}

/** Those in a row that `same` says are one, from its first year to its last. */
export function spansOf<T>(
	years: readonly (T & { readonly year: number })[],
	same: (a: T, b: T) => boolean,
) {
	const spans: { value: T; from: number; to: number }[] = [];
	for (const row of years) {
		const last = spans.at(-1);
		if (last && same(last.value, row)) last.to = row.year;
		else spans.push({ value: row, from: row.year, to: row.year });
	}
	return spans;
}

/** Where the facts of `year` end for `team`: its last stage, or now. */
export const lastPosition = (
	placings: readonly Placing[],
	year: number,
	team: string,
) =>
	placings
		.filter((row) => row.year === year && row.team === team)
		.map(({ position }) => position)
		.sort((a, b) => a - b)
		.at(-1) ?? Number.MAX_SAFE_INTEGER;

function coachSpans(
	coachAt: (position: number) => HistoryPerson | null,
	placings: readonly Placing[],
	season: number,
	team: string,
) {
	const ends = placings
		.filter((row) => row.team === team)
		.sort((a, b) => a.position - b.position)
		.map(({ year, position }) => ({ year, position }));
	const now = { year: season, position: Number.MAX_SAFE_INTEGER };
	const held = [...ends, now].flatMap(({ year, position }) => {
		const coach = coachAt(position);
		return coach ? [{ year, coach }] : [];
	});
	return spansOf(
		held,
		(a, b) => a.coach.id === b.coach.id && a.coach.handle === b.coach.handle,
	).map(({ value, from, to }) => ({ ...value.coach, from, to }));
}

/** What a year is worth to be one of the best of the club. */
function bestYears(years: CareerTeamHistory["years"]) {
	return years
		.map(({ year, titles, lostFinals, place }) => ({
			year,
			points: honourPoints({ titles, lostFinals }),
			place: place?.from ?? Number.MAX_SAFE_INTEGER,
		}))
		.filter(({ points }) => points > 0)
		.sort((a, b) => b.points - a.points || a.place - b.place || b.year - a.year)
		.map(({ year }) => year);
}

const inYear = <T extends { readonly year: number }>(
	rows: readonly T[],
	year: number,
) => rows.filter((row) => row.year === year);

/** Who won or lost a final with `team` in a real year and is still known. */
function realFive(
	honours: RealHonours | undefined,
	names: Names,
	year: number,
	team: string,
) {
	if (!honours) return [];
	const { competitions, players } = honours;
	const isOwn = (at: number, side: "champion" | "runnerUp") =>
		competitions[at]?.year === year && competitions[at]?.[side]?.id === team;
	return realSquad(
		players,
		names,
		year,
		({ titles, lostFinals }) =>
			titles.some((at) => isOwn(at, "champion")) ||
			lostFinals.some((at) => isOwn(at, "runnerUp")),
	);
}

/** `career.teamHistory` of `team`; `null` before the first season. */
export function careerTeamHistory(
	career: Career,
	team: string,
	rows: Omit<HistoryRows, "honours">,
): CareerTeamHistory | null {
	const { season } = career.season;
	if (!season) return null;
	const first = firstSeasonOf(career);
	const names = careerNames(career);
	const before = (career.content.honours?.competitions ?? []).filter(
		({ year }) => year < first,
	);
	const won = [
		...realResults(before, "champion"),
		...careerResults(season, rows.titles, "champion"),
	].filter(({ club }) => club === team);
	const lost = [
		...realResults(before, "runnerUp"),
		...careerResults(season, rows.titles, "runnerUp"),
	].filter(({ club }) => club === team);
	const coachAt = coachesOf(career, names, team, rows.moves);
	const own = rows.placings.filter((row) => row.team === team);
	const known = [...won, ...lost, ...own].map(({ year }) => year);
	const plays = season.graph.teams.has(team) ? [season.year] : [];
	const years = [...new Set([...known, ...plays])]
		.sort((a, b) => a - b)
		.map((year) => {
			const real = year < first;
			return {
				year,
				real,
				place: leaguePlace(season, rows.placings, year, team),
				titles: inYear(won, year),
				lostFinals: inYear(lost, year),
				coach: real ? null : coachAt(lastPosition(own, year, team)),
				five: real
					? realFive(career.content.honours, names, year, team)
					: fiveOf(squadOf(inYear(rows.rosters, year), names)),
			};
		});
	return {
		team,
		years,
		coaches:
			plays.length || own.length
				? coachSpans(coachAt, own, season.year, team)
				: [],
		best: bestYears(years),
	};
}
