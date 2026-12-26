import {
	type CareerHistory,
	type CareerTeamHistory,
	type CareerTitles,
	type HistoryAllPro,
	type HistoryClub,
	type HistoryPerson,
	type HistoryPlayer,
	type HistoryResult,
	type HistorySplit,
	type HistoryTitle,
	HONOUR_EVENTS,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { countsOf } from "../../competition/honour-counts";
import { competitionName } from "../../competition/names";
import { LEAGUES } from "../../draft/setup-screen";
import { plainName } from "../../draft/team-crest";
import type {
	ChampionTeam,
	Edition,
	Honour,
	PastClub,
	PastPerson,
	PastPlayer,
	Split,
} from "./history-view";
import type { ChartYear } from "./place-layout";
import type { LostFinal } from "./year-poster";

// From what the core answers about the history (#1722) to what its screens
// show: the only file here that knows the shape of those answers.

export interface Names {
	readonly t: Translate;
	/** Of a club of the career by its id; any other comes back as it is. */
	readonly teamName: (id: string) => string;
}

export const clubOf = (
	{ teamName }: Names,
	{ team, club }: HistoryClub,
): PastClub => ({ id: club, name: plainName(teamName(team)), team });

const careerClub = (names: Names, team: string) =>
	clubOf(names, { team, club: team });

export const personOf = ({ id, handle }: HistoryPerson): PastPerson => ({
	id: id ?? handle,
	name: handle,
});

const orderOf = (role: Role | null) =>
	role === null ? ROLES.length : ROLES.indexOf(role);

/**
 * Five by role; whose role is not known, at the end. More are known of some
 * real years: the second one of a role only fills a place nobody has.
 */
export function fiveOf(players: readonly HistoryPlayer[]): PastPlayer[] {
	const need = (player: HistoryPlayer) => {
		if (player.role === null) return 1;
		return players.find(({ role }) => role === player.role) === player ? 0 : 2;
	};
	return [...players]
		.sort((a, b) => need(a) - need(b))
		.slice(0, ROLES.length)
		.sort((a, b) => orderOf(a.role) - orderOf(b.role))
		.map((player) => ({ ...personOf(player), role: player.role }));
}

/** A real year names its split: «Spring», of «EU LCS 2018 Spring». */
const realSplit = (competition: string) =>
	/ \d{4} (.+)$/.exec(competition)?.[1] ?? null;

const SEASONS = ["winter", "spring", "summer"];

function splitNamed({ t }: Names, id: string): Split {
	const name = t(`competition.split.${id}` as "competition.split.spring", {
		defaultValue: id,
	});
	return { name, short: name.replace(/ Split$/, "") };
}

type SplitOf = Pick<HistoryTitle, "split" | "competition" | "tournament">;
function splitOf(
	names: Names,
	{ split, competition, tournament }: SplitOf,
): Split | null {
	if (split) return splitNamed(names, split);
	const real = realSplit(competition);
	if (!real) return null;
	const season = real.toLowerCase();
	if (SEASONS.includes(season)) return splitNamed(names, season);
	if (real.startsWith("Split")) return { name: real, short: real };
	const league = competitionName(names.t, tournament);
	return { name: `${league} ${real}`, short: real, own: true };
}

/** `null` for a split that gives no title. */
export function editionOf(names: Names, title: HistoryTitle): Edition | null {
	const { champion, runnerUp, score } = title;
	return (
		champion && {
			split: splitOf(names, title),
			champion: clubOf(names, champion),
			runnerUp: runnerUp && clubOf(names, runnerUp),
			score,
		}
	);
}

/** Next to others, one without a split goes by its league: «LCK», by its cup. */
function editionsOf(names: Names, titles: readonly HistoryTitle[]): Edition[] {
	const won = titles.filter(({ champion }) => champion);
	return won.flatMap((title) => {
		const edition = editionOf(names, title);
		if (!edition || edition.split || won.length < 2) return edition ?? [];
		const name = competitionName(names.t, title.tournament);
		return { ...edition, split: { name, short: name, own: true } };
	});
}

/** What the front page of an edition tells. */
interface Cover {
	readonly champions: ChampionTeam | null;
	readonly places: readonly { club: PastClub; place: number }[];
	readonly final: HistorySplit["final"];
	readonly real: boolean;
}

function championsOf(split: HistorySplit): ChampionTeam | null {
	const { lineup, others, substitutes, coach, mvp, finalMvp } = split;
	if (!lineup.length && !coach) return null;
	return {
		players: fiveOf(lineup),
		others: others.map((player) => ({
			...personOf(player),
			games: player.games ?? 0,
		})),
		substitutes: substitutes.map(personOf),
		coach: coach && personOf(coach),
		mvp: mvp?.id ?? null,
		finalMvp: finalMvp?.id ?? null,
	};
}

/** The clubs that fit in a row under the headline. */
const PLACES = 8;

const coverOf = (names: Names, split: HistorySplit, real: boolean): Cover => ({
	champions: championsOf(split),
	places: [...split.places]
		.sort((a, b) => a.from - b.from)
		.slice(0, PLACES)
		.map(({ team, from }) => ({ club: careerClub(names, team), place: from })),
	final: split.final,
	real,
});

/** A competition in a year. */
export interface YearCompetition {
	readonly competition: string;
	/** Its titles so far, in order, each one with its front page. */
	readonly editions: readonly Edition[];
	readonly covers: readonly Cover[];
	/** The split that gives no title, if any. */
	readonly untitled: string | undefined;
	/** Then the last title is the one of the year. */
	readonly finished: boolean;
	/** The season day of its first series, while it has not finished. */
	readonly startDay: number | undefined;
}

/** What each of `competitions` gave that year; not the ones it did not have. */
export const readYear = (
	names: Names,
	{ real, splits, inPlay }: CareerHistory,
	competitions: readonly string[],
): YearCompetition[] =>
	competitions.flatMap((competition) => {
		const own = splits.filter(({ tournament }) => tournament === competition);
		const ahead = inPlay.find(({ tournament }) => tournament === competition);
		if (!own.length && !ahead) return [];
		const untitled = own.find(({ champion }) => !champion);
		return {
			competition,
			editions: editionsOf(names, own),
			covers: own
				.filter(({ champion }) => champion)
				.map((split) => coverOf(names, split, real)),
			untitled: untitled && splitOf(names, untitled)?.name,
			finished: !ahead,
			startDay: ahead?.startDay,
		};
	});

/** The first with its champion of the year or, before any, with a title. */
export const firstOpen = (year: readonly YearCompetition[]) => {
	const titled = year.filter(({ editions }) => editions.length > 0);
	const first = titled.find(({ finished }) => finished) ?? titled[0];
	return first?.competition ?? null;
};

/** The first year there is something of. */
export const firstYearOf = ({
	titles: [title],
	firstSeason,
}: Pick<CareerTitles, "titles" | "firstSeason">) =>
	Math.min(title?.year ?? firstSeason, firstSeason);

/** Those the career plays: the internationals, then its leagues. */
export function competitionsIn({
	firstSeason,
	titles,
	inPlay,
}: Pick<CareerTitles, "firstSeason" | "season" | "titles" | "inPlay">) {
	const played = [
		...inPlay,
		...titles.filter(({ year }) => year >= firstSeason),
	];
	const leagueOrder = (tournament: string) => {
		const at = LEAGUES.indexOf(tournament);
		return at < 0 ? LEAGUES.length : at;
	};
	const ids = HONOUR_EVENTS.flatMap((event) =>
		played
			.filter((one) => one.event === event)
			.map(({ tournament }) => tournament)
			.sort((a, b) => leagueOrder(a) - leagueOrder(b)),
	);
	return [...new Set(ids)];
}

/** What a competition gave each year, for the wall of everything won. */
export function resultsOf(
	names: Names,
	{ titles, season, inPlay }: CareerTitles,
) {
	const byCell = new Map<string, HistoryTitle[]>();
	for (const title of titles) {
		const cell = `${title.tournament} ${title.year}`;
		byCell.set(cell, [...(byCell.get(cell) ?? []), title]);
	}
	const ahead = new Set(inPlay.map(({ tournament }) => tournament));
	return (competition: string, year: number) => {
		const own = byCell.get(`${competition} ${year}`);
		return (
			own && {
				editions: editionsOf(names, own),
				finished: year < season || !ahead.has(competition),
			}
		);
	};
}

/** The titles of a club by competition; each split is one. */
export const wonBy = ({ titles }: Pick<CareerTitles, "titles">, club: string) =>
	countsOf(titles.filter(({ champion }) => champion?.club === club));

export function honourOf(
	names: Names,
	result: Pick<HistoryResult, "event" | "tournament"> & SplitOf,
): Honour {
	const { event, tournament } = result;
	const split = splitOf(names, result);
	const name = competitionName(names.t, tournament);
	const full = split && (split.own ? split.name : `${name}, ${split.name}`);
	return { event, tournament, name: full ?? name };
}

export const lostFinalOf = (
	names: Names,
	result: HistoryResult,
): LostFinal => ({
	...honourOf(names, result),
	winner: result.rival && clubOf(names, result.rival),
});

/** A year of a club: for its chart, its poster and its best teams. */
export interface ClubYear extends ChartYear {
	readonly real: boolean;
	readonly lostFinals: readonly LostFinal[];
	readonly players: readonly PastPlayer[];
	/** Id of the one who was the best of most games. */
	readonly mvp: string | null;
}

export function clubYear(
	names: Names,
	entry: CareerTeamHistory["years"][number],
): ClubYear {
	const { year, real, place, titles, lostFinals, coach, five } = entry;
	const most = Math.max(0, ...five.map(({ best }) => best ?? 0));
	const best = most > 0 ? five.find((player) => player.best === most) : null;
	return {
		year,
		real,
		place: place?.from ?? null,
		titles: titles.map((title) => honourOf(names, title)),
		lostFinals: lostFinals.map((final) => lostFinalOf(names, final)),
		coach: coach && personOf(coach),
		players: fiveOf(five),
		mvp: best?.id ?? null,
	};
}

/** Every year of a club in a row, also the ones nothing is known of. */
export function teamYears(names: Names, { years }: CareerTeamHistory) {
	const known = years.map((entry) => clubYear(names, entry));
	return known.flatMap((entry, at) => [
		...yearsBetween(known[at - 1]?.year, entry.year).map(unknownYear),
		entry,
	]);
}

/** Those that nobody recorded, from one year to a later one. */
export const yearsBetween = (from: number | undefined, to: number) =>
	from === undefined
		? []
		: Array.from({ length: to - from - 1 }, (_, at) => from + 1 + at);

/** Only a real one can be missing: the career keeps all of its own. */
const unknownYear = (year: number): ClubYear => ({
	year,
	real: true,
	place: null,
	titles: [],
	lostFinals: [],
	coach: null,
	players: [],
	mvp: null,
});

/** The one to open: the last one with something to show. */
export const lastPlayed = (years: readonly ClubYear[]) =>
	(
		years
			.filter(({ players, place }) => players.length || place !== null)
			.at(-1) ?? years.at(-1)
	)?.year;

/** Of the years with nothing won, the ones a list has room for. */
const WITHOUT_TITLES = 8;

/**
 * Those with honours as the core orders them, by what they weigh (`best`), and
 * then the best places, latest first.
 */
export function bestYears(
	years: readonly ClubYear[],
	best: CareerTeamHistory["best"],
): ClubYear[] {
	const honoured = best.flatMap(
		(year) => years.find((one) => one.year === year) ?? [],
	);
	const placed = years
		.filter((year) => year.place !== null && !honoured.includes(year))
		.sort((a, b) => (a.place ?? 0) - (b.place ?? 0) || b.year - a.year);
	return [...honoured, ...placed].filter(
		({ titles }, at) => titles.length > 0 || at < WITHOUT_TITLES,
	);
}

/** One of the best five of a league. */
export interface AllPro extends PastPerson {
	readonly role: Role;
	readonly club: PastClub;
	readonly score: number;
	/** What makes it: the mean of his ratings and the places of his clubs. */
	readonly rating: number;
	readonly bonus: number;
	/** Times the best of a game. */
	readonly best: number;
}

const allPro = (names: Names, player: HistoryAllPro): AllPro => ({
	...personOf(player),
	role: player.role,
	club: careerClub(names, player.team),
	score: player.score / 10,
	rating: player.rating / 10,
	bonus: player.bonus / 10,
	best: player.best,
});

/** The first, second and third team of a league, each one by role. */
export const allProOf = (names: Names, year: CareerHistory, league: string) =>
	(year.allPro.find((one) => one.league === league)?.teams ?? []).map((team) =>
		[...team]
			.sort((a, b) => orderOf(a.role) - orderOf(b.role))
			.map((player) => allPro(names, player)),
	);
