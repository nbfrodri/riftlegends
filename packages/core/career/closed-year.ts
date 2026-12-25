import { HONOUR_EVENTS } from "@rift-legends/contracts";
import { honourPoints } from "../players/popularity";
import type { Career } from "./career";
import { careerFinals } from "./finals";
import type { BoardSeason } from "./objectives";
import type { CareerRows } from "./player-record";
import { type StageFinished, seasonRecord } from "./reputation";
import { knownSquads } from "./squad-popularity";

// What a club and its rivals did in the season that closed: who is behind each
// reason its fans moved for (plan 30, fans and prestige, U1; #2018).

/** The stages of a closed season, in their order, as its rule read them. */
const finishedIn = (
	{ formats }: BoardSeason,
	{ placings }: CareerRows,
	closed: number,
): StageFinished[] =>
	formats.flatMap(({ id: competition, stages }) =>
		stages.flatMap(({ id: stage }) => {
			const standings = placings.filter(
				(row) =>
					row.year === closed &&
					row.competition === competition &&
					row.stage === stage,
			);
			return standings.length ? [{ competition, stage, standings }] : [];
		}),
	);

interface League {
	readonly season: BoardSeason;
	readonly rivals: readonly string[];
}

function readClosed(
	career: Career,
	{ season, rivals }: League,
	team: string,
	rows: CareerRows,
) {
	const year = season.year - 1;
	const honours = rows.honours.filter((row) => row.year === year);
	const finals = careerFinals({
		graph: season.graph,
		rows: { ...rows, honours },
	}).sort(
		(a, b) => HONOUR_EVENTS.indexOf(a.event) - HONOUR_EVENTS.indexOf(b.event),
	);
	const resultsOf = (club: string) => ({
		titles: finals.filter(({ champion }) => champion === club),
		lostFinals: finals.filter(({ second }) => second === club),
	});
	const named = ({ titles, lostFinals }: ReturnType<typeof resultsOf>) => ({
		titles: titles.map(({ competition }) => competition),
		lostFinals: lostFinals.map(({ competition }) => competition),
	});
	const squad = knownSquads(career, rows, year, team).get(team) ?? [];
	return {
		placement:
			seasonRecord(
				{
					year,
					competitions: season.formats,
					teams: [...season.graph.teams.values()],
					finished: finishedIn(season, rows, year),
				},
				team,
			)?.placement ?? rivals.length,
		...named(resultsOf(team)),
		rivals: rivals
			.filter((club) => club !== team)
			.map((club) => {
				const results = resultsOf(club);
				return { club, results, points: honourPoints(results) };
			})
			.filter(({ points }) => points > 0)
			.sort((a, b) => b.points - a.points)
			.map(({ club, results }) => ({ team: club, ...named(results) })),
		squad: [...squad].sort((a, b) => b.points - a.points).map(({ id }) => id),
	};
}

type Closed = ReturnType<typeof readClosed>;
const NOBODY_KEPT_IT = {
	placement: null,
	titles: [],
	lostFinals: [],
	rivals: [],
	squad: [],
};

interface Known {
	readonly rows: CareerRows;
	readonly year: number;
	readonly of: Map<string, Closed>;
}
/** The last year each career read, by its copy of the content: it is closed. */
const known = new WeakMap<object, Known>();

/** What the clubs of the league did in the season that closed. */
export function closedYear(
	career: Career,
	league: League,
	team: string,
	rows: CareerRows | undefined,
): Closed | typeof NOBODY_KEPT_IT {
	if (!rows) return NOBODY_KEPT_IT;
	const { year } = league.season;
	let last = known.get(career.content);
	if (last?.rows !== rows || last.year !== year) {
		last = { rows, year, of: new Map() };
		known.set(career.content, last);
	}
	const read = last.of.get(team) ?? readClosed(career, league, team, rows);
	last.of.set(team, read);
	return read;
}
