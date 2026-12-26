import type {
	CareerPlayerCareer,
	HistoryClub,
	RealHonours,
} from "@rift-legends/contracts";
import type { RunningSeason, SeasonContent } from "../competition/handlers";
import { clubYearsOf } from "../content/club-years";
import { idiv } from "../math/int";
import { groupBy, yearAwards } from "./awards";
import type { Career } from "./career";
import { honourEvent } from "./finals";
import type { SplitRoster } from "./history";
import {
	careerResults,
	lastPosition,
	leaguePlace,
	realResults,
	spansOf,
} from "./history-club";
import {
	careerNames,
	coachesOf,
	fiveOf,
	type Names,
	namesOf,
	squadOf,
} from "./history-people";
import {
	awardRows,
	clubOf,
	clubsOf,
	endedSplits,
	type HistoryRows,
} from "./history-titles";
import {
	firstSeasonOf,
	givenAllPro,
	realPast,
	tournamentOf,
} from "./player-record";

// A player year by year (plan 27, H2; #1722), as his card tells it.

type Year = CareerPlayerCareer["years"][number];
type Award = Year["awards"][number];

const NO_GAMES = {
	games: 0,
	wins: 0,
	kills: 0,
	deaths: 0,
	assists: 0,
	best: 0,
	rating: 0,
};
/** Everything of `rows` added up. */
const sumOf = (rows: readonly SplitRoster[]) =>
	rows.reduce(
		(sum, row) => ({
			games: sum.games + row.games,
			wins: sum.wins + row.wins,
			kills: sum.kills + row.kills,
			deaths: sum.deaths + row.deaths,
			assists: sum.assists + row.assists,
			best: sum.best + row.best,
			rating: sum.rating + row.rating,
		}),
		NO_GAMES,
	);

const differentClubs = (clubs: readonly HistoryClub[]) => [
	...new Map(clubs.map((club) => [club.club, club])).values(),
];

/** The real years before `first`: what he won, and where if it is known. */
function realYears(
	honours: RealHonours | undefined,
	player: string,
	first: number,
	known: { readonly team: string; readonly since: number } | undefined,
): Year[] {
	const own = honours?.players.find((row) => row.player === player);
	const results = (at: readonly number[], side: "champion" | "runnerUp") =>
		realResults(
			at.flatMap((index) => honours?.competitions[index] ?? []),
			side,
		).filter(({ year }) => year < first);
	const titles = results(own?.titles ?? [], "champion");
	const lostFinals = results(own?.lostFinals ?? [], "runnerUp");
	const past = honours && realPast(honours, player, first);
	const awards = past?.awards ?? [];
	const atClub: number[] = [];
	for (let year = known?.since ?? first; year < first; year++)
		atClub.push(year);
	const years = new Set([
		...[...titles, ...lostFinals, ...awards].map(({ year }) => year),
		...(past?.starterYears ?? []),
		...atClub,
	]);
	return [...years]
		.sort((a, b) => a - b)
		.map((year) => {
			const of = <T extends { readonly year: number }>(rows: readonly T[]) =>
				rows.filter((row) => row.year === year);
			const clubs = [...of(titles), ...of(lostFinals)].map(
				({ team, club }) => ({ team, club }),
			);
			return {
				year,
				real: true,
				clubs: differentClubs([
					...(known && year >= known.since ? [clubOf(known.team)] : []),
					...clubs,
				]),
				place: null,
				games: null,
				rating: null,
				titles: of(titles),
				lostFinals: of(lostFinals),
				awards: of(awards).map((award) => ({
					...award,
					tournament: tournamentOf({
						event: award.event,
						name: award.competition,
					}),
					split: null,
				})),
				mates: [],
				coach: null,
			};
		});
}

interface CareerSource {
	readonly career: Career;
	readonly season: RunningSeason;
	readonly names: Names;
	readonly rows: HistoryRows;
	readonly player: string;
}

/** The awards of a year: one of each split, and the ideal team of its league. */
function awardsIn(
	{ season, rows, player }: CareerSource,
	year: number,
	competitions: readonly string[],
): Award[] {
	const splits = competitions.flatMap((competition): Award[] => {
		const event = honourEvent(season.graph, competition);
		if (!event) return [];
		return endedSplits(season, rows, { year, competition }).flatMap(
			({ split, best, title }) => {
				const given = {
					year,
					event,
					tournament: competition,
					competition,
					split: split || null,
				};
				return [
					...(event === "league" && best?.player === player
						? [{ ...given, award: "leagueMvp" as const }]
						: []),
					...(title?.mvp?.player === player
						? [{ ...given, award: "finalsMvp" as const }]
						: []),
				];
			},
		);
	});
	const ideal = givenAllPro(yearAwards(season.graph, awardRows(rows), year))
		.filter((given) => given.player === player)
		.map(
			({ competition, award }): Award => ({
				year,
				event: "league",
				tournament: competition,
				competition,
				split: null,
				award,
			}),
		);
	return [...splits, ...ideal];
}

function careerYear(source: CareerSource, year: number, now: string | null) {
	const { career, season, names, rows, player } = source;
	const inYear = rows.rosters.filter((row) => row.year === year);
	const own = inYear.filter((row) => row.player === player);
	const clubs = [...new Set([...clubsOf(own), ...(now === null ? [] : [now])])];
	const [club = ""] = clubs;
	const { games, rating } = sumOf(own);
	const took = (
		finalist: string | null,
		title: { competition: string; split: string },
	) =>
		own.some(
			(row) =>
				row.team === finalist &&
				row.competition === title.competition &&
				row.split === title.split,
		);
	const titles = rows.titles.filter((title) => title.year === year);
	const won = titles.filter((title) => took(title.team, title));
	const lost = titles.filter(
		(title) => !won.includes(title) && took(title.runnerUp, title),
	);
	const squad = squadOf(
		inYear.filter((row) => row.team === club),
		names,
	);
	const role = squad.find(({ id }) => id === player)?.role;
	return {
		year,
		real: false,
		clubs: clubs.map(clubOf),
		place: leaguePlace(season, rows.placings, year, club),
		games,
		rating: games ? idiv(rating * 10, games) : null,
		titles: careerResults(season, won, "champion"),
		lostFinals: careerResults(season, lost, "runnerUp"),
		awards: awardsIn(source, year, [
			...new Set(own.map(({ competition }) => competition)),
		]),
		mates: fiveOf(squad.filter(({ id }) => id !== player)).filter(
			(mate) => mate.role !== role,
		),
		coach: club
			? coachesOf(
					career,
					names,
					club,
					rows.moves,
				)(lastPosition(rows.placings, year, club))
			: null,
	};
}

/** The clubs of `years` in a row; the one he was in goes on first. */
function clubSpans(years: readonly Year[]) {
	let last: string | undefined;
	const stays = years.flatMap(({ year, clubs }) => {
		const ordered = [...clubs].sort(
			(a, b) => Number(b.club === last) - Number(a.club === last),
		);
		last = ordered.at(-1)?.club ?? last;
		return ordered.map((club) => ({ ...club, year }));
	});
	return spansOf(stays, (a, b) => a.club === b.club).map(
		({ value: { team, club }, from, to }) => ({ team, club, from, to }),
	);
}

/** `career.playerCareer` before a career: only what the content knows (H7). */
export function realPlayerCareer(
	content: SeasonContent,
	player: string,
): CareerPlayerCareer {
	const years = realYears(
		content.honours,
		player,
		Number.MAX_SAFE_INTEGER,
		undefined,
	);
	const { rating: _rating, ...totals } = NO_GAMES;
	return {
		player: namesOf(content).person(player),
		firstSeason: null,
		years,
		spans: clubSpans(years),
		totals,
		retired: null,
	};
}

/** `career.playerCareer`. */
export function careerPlayerCareer(
	career: Career,
	player: string,
	rows: HistoryRows,
): CareerPlayerCareer | null {
	const { season } = career.season;
	if (!season) return null;
	const names = careerNames(career);
	const source = { career, season, names, rows, player };
	const first = firstSeasonOf(career);
	const own = rows.rosters.filter((row) => row.player === player);
	const now =
		season.content.content.players.find(({ id }) => id === player)?.team ??
		null;
	const played = [...groupBy(own, ({ year }) => String(year)).values()].flatMap(
		([row]) => (row ? [row.year] : []),
	);
	const inCareer = new Set([...played, ...(now ? [season.year] : [])]);
	const years = [
		...realYears(
			career.content.honours,
			player,
			first,
			clubYearsOf(career.set).find(({ id }) => id === player),
		),
		...[...inCareer]
			.sort((a, b) => a - b)
			.map((year) =>
				careerYear(source, year, year === season.year ? now : null),
			),
	];
	const { rating: _rating, ...totals } = sumOf(own);
	const last = rows.moves
		.filter(({ kind, person }) => kind === "player" && person === player)
		.at(-1);
	return {
		player: names.person(player),
		firstSeason: first,
		years,
		spans: clubSpans(years),
		totals,
		retired: last && !last.from && !last.to ? last.year : null,
	};
}
