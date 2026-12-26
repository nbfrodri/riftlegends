import { ageOn } from "@rift-legends/contracts/age";
import type { RealFreeAgent } from "@rift-legends/contracts/real-free-agents";
import { currentVersion } from "../../packages/core/pipeline.ts";
import { parseBirthDate } from "./birthdate.ts";
import { careerStrength } from "./career.ts";
import type { CargoRow } from "./client.ts";
import { type ExProLeague, exProLeague } from "./ex-pro-leagues.ts";
import type { ExProSource } from "./ex-pro-queries.ts";
import { byGames, leagueSeason } from "./ex-pro-ratings.ts";
import { picksOf } from "./legend-prime.ts";
import { topSeasons } from "./legend-survey.ts";
import { idlePool } from "./legends.ts";
import { countryCode } from "./nationality.ts";
import { groupBy, key, roleOf } from "./normalization.ts";
import { eventSides } from "./player-careers.ts";
import { compare } from "./queries.ts";
import { leagues, starterGames, type TopLeagueId } from "./scope.ts";

// Plan 53, R1-R3 and R8 (#1799): the real players without a team.

/** Whoever last played before this year stays out (DU7). */
const firstLastYear = 2016;

/** What the levels of an ex-pro are measured with. */
export interface ExProScale {
	/** League points of each league of the game. */
	points: ReadonlyMap<string, number>;
	/** Points of a former league, by region. */
	regionPoints: ReadonlyMap<TopLeagueId, number>;
	/** Median starter of the second divisions of each region. */
	medians: ReadonlyMap<TopLeagueId, number>;
}

/**
 * One person can be filed under several links: old names that redirect and
 * other cases (#1911). The page every link leads to is the person.
 */
export function pageResolver(clubs: readonly CargoRow[]) {
	const pages = new Map<string, string>();
	for (const { Link, Page } of clubs)
		if (Link && Page) {
			pages.set(Page.toLowerCase(), Page);
			pages.set(Link.toLowerCase(), Page);
		}
	return (link: string) => pages.get(link.toLowerCase()) ?? link;
}

const yearOf = (row: CargoRow) => Number(row.Year);
const gamesOf = (rows: readonly CargoRow[]) =>
	rows.reduce((total, row) => total + Number(row.Games), 0);
const newest = (rows: readonly CargoRow[]) => Math.max(...rows.map(yearOf));
const inYear = (rows: readonly CargoRow[], year: number) =>
	rows.filter((row) => yearOf(row) === year);

/** The rows in the leagues that rate a player, each with what it is today. */
const rated = (rows: readonly CargoRow[]) =>
	rows.flatMap((row) => {
		const league = exProLeague(row.League ?? "", yearOf(row));
		return league ? [{ row, league }] : [];
	});

/** The last club: that of the last known game, or of most games that year. */
function lastTeam(clubs: readonly CargoRow[], stats: readonly CargoRow[]) {
	// Games out of the official count are only in the stats.
	const known = [...clubs, ...stats].filter(
		(row) =>
			row.Team &&
			row.Team !== "No Team" &&
			!row.Leagues?.split(",").every((league) => eventSides.has(league)),
	);
	if (!known.length) return undefined;
	const year = newest(known);
	const teams = byGames(inYear(known, year), (row) => row.Team ?? "");
	const dated = inYear(stats, year)
		.filter((row) => teams.includes(row.Team ?? ""))
		.sort((a, b) => compare(b.LastGame ?? "", a.LastGame ?? ""));
	return dated[0]?.Team ?? teams[0];
}

/** The role of most games in the last two years played. */
function lastRole(rows: readonly CargoRow[]) {
	const [last = 0, before = 0] = [...new Set(rows.map(yearOf))].sort(
		(a, b) => b - a,
	);
	const recent = [...inYear(rows, last), ...inYear(rows, before)];
	return byGames(recent, (row) => row.Role ?? "")[0];
}

/**
 * The last season with enough games in one league. Someone who changed role
 * is rated in the last season of the present one; if none has games enough,
 * there is nothing to rate it with and the last season decides the role.
 */
function sampleOf(stats: readonly CargoRow[]) {
	const rows = rated(stats).map(({ row }) => row);
	const seasons = Array.from(
		groupBy(rows, (row) => key(row.League ?? "", row.Year ?? "")).values(),
		(own) => ({
			year: newest(own),
			name: own[0]?.League ?? "",
			roleName: byGames(own, (row) => row.Role ?? "")[0],
			games: gamesOf(own),
		}),
	)
		.filter(({ games }) => games >= starterGames)
		.sort(
			(a, b) => b.year - a.year || b.games - a.games || compare(a.name, b.name),
		);
	const present = lastRole(rows);
	const season =
		seasons.find(({ roleName }) => roleName === present) ?? seasons[0];
	if (!season) return undefined;
	const { year, name, games } = season;
	const role = roleOf(season.roleName);
	const league = exProLeague(name, year);
	return role && league ? { year, name, league, role, games } : undefined;
}

/** The year of the last game; that of its season if the date is not known. */
function lastYearOf(clubs: readonly CargoRow[], stats: readonly CargoRow[]) {
	const season = newest([...clubs, ...stats]);
	const dates = inYear(stats, season).flatMap((row) => row.LastGame || []);
	const last = dates.sort(compare).at(-1);
	return last ? Number(last.slice(0, 4)) : season;
}

/** Where they last played, among the leagues that place somebody. */
function lastLeague(stats: readonly CargoRow[]): ExProLeague | undefined {
	return rated(stats).sort((a, b) =>
		compare(b.row.LastGame ?? "", a.row.LastGame ?? ""),
	)[0]?.league;
}

/** What Leaguepedia knows of one person, under all their links. */
interface Person {
	row: CargoRow;
	clubs: CargoRow[];
	stats: CargoRow[];
	games: CargoRow[];
	finals: CargoRow[];
}

/** R1, before the level: games enough, a birth date and a year since 2016. */
function candidate({ row, clubs, stats }: Person, season: number) {
	const birthDate = parseBirthDate(row.Birthdate);
	const team = lastTeam(clubs, stats);
	const lastYear = lastYearOf(clubs, stats);
	const sample = sampleOf(stats);
	const last = lastLeague(stats);
	if (!birthDate || !team || !sample || !last) return undefined;
	if (lastYear < firstLastYear || lastYear > season) return undefined;
	return { birthDate, team, lastYear, sample, last };
}

/** Champions of the rated year and of the last one, as with the legends (L5). */
function poolOf(
	stats: readonly CargoRow[],
	years: readonly number[],
	idle: number,
	championOf: (name: string) => string | undefined,
) {
	const picks = stats
		.filter((row) => years.includes(yearOf(row)))
		.flatMap(picksOf)
		.flatMap((name) => championOf(name) ?? []);
	return idlePool(picks, idle);
}

/** Region, level of today, age and id (R8). */
function inOrder(season: number) {
	const place = new Map<string, number>(leagues.map(({ id }, i) => [id, i]));
	const age = (row: RealFreeAgent) =>
		ageOn(row.birthDate, `${season}-01-01`) ?? 0;
	return (a: RealFreeAgent, b: RealFreeAgent) =>
		(place.get(a.region) ?? 0) - (place.get(b.region) ?? 0) ||
		b.levelToday - a.levelToday ||
		age(a) - age(b) ||
		compare(a.id, b.id);
}

export function buildExPros(
	source: ExProSource,
	{
		season,
		occupied,
		scale,
		championOf,
	}: {
		season: number;
		/** Ids on a roster, on a staff or among the legends (R2). */
		occupied: Iterable<string>;
		scale: ExProScale;
		championOf: (name: string) => string | undefined;
	},
): RealFreeAgent[] {
	const pageOf = pageResolver(source.clubs);
	const taken = new Set([...occupied].map((id) => pageOf(id).toLowerCase()));
	const byPage = (rows: readonly CargoRow[]) => {
		const linked = rows.filter((row) => row.Link);
		return groupBy(
			linked.map((row): CargoRow => ({ ...row, Link: pageOf(row.Link ?? "") })),
			(row) => row.Link ?? "",
		);
	};
	const clubs = byPage(source.clubs);
	const stats = byPage(source.stats);
	const games = byPage(source.games);
	const finals = byPage(source.finals);
	const seasonRows = groupBy([...stats.values()].flat(), (row) =>
		key(row.League ?? "", row.Year ?? ""),
	);
	const seasons = new Map<string, ReturnType<typeof leagueSeason>>();
	const seasonIn = (league: string, year: number) => {
		const id = key(league, String(year));
		const built = seasons.get(id) ?? leagueSeason(seasonRows.get(id) ?? []);
		seasons.set(id, built);
		return built;
	};
	const pointsOf = ({ region, league }: ExProLeague) =>
		(league === undefined
			? scale.regionPoints.get(region)
			: scale.points.get(league)) ?? 0;

	const freeAgent = (id: string, person: Person) => {
		const found = candidate(person, season);
		if (!found) return [];
		const { birthDate, team, lastYear, sample, last } = found;
		const { year, name, league, role } = sample;
		const career = careerStrength(
			topSeasons(person.games, person.finals),
			year,
		);
		const past = seasonIn(name, year).rate(id, role, pointsOf(league), career);
		const { level: levelToday } = currentVersion(
			// A few games after the rated season are not a year competing.
			{ ...past, role, birthDate, peak: 0, year, lastYear: year },
			season,
		);
		if (levelToday < (scale.medians.get(last.region) ?? Infinity)) return [];
		const nationality =
			countryCode(person.row.NationalityPrimary) ??
			countryCode(person.row.Country);
		const row: RealFreeAgent = {
			id,
			handle: id.split("~")[0] ?? id,
			region: last.region,
			role,
			...(nationality ? { nationality } : {}),
			birthDate,
			lastTeam: team,
			lastYear,
			...(last.league ? { lastLeague: last.league } : {}),
			year,
			league: name,
			games: sample.games,
			level: past.level,
			levelToday,
			attributes: past.attributes,
			estimated: past.estimated,
			...poolOf(person.stats, [year, lastYear], season - lastYear, championOf),
		};
		return [row];
	};

	return source.people
		.flatMap((row) => {
			const id = pageOf(row.Link ?? "");
			if (!id || taken.has(id.toLowerCase())) return [];
			return freeAgent(id, {
				row,
				clubs: clubs.get(id) ?? [],
				stats: stats.get(id) ?? [],
				games: games.get(id) ?? [],
				finals: finals.get(id) ?? [],
			});
		})
		.sort(inOrder(season));
}
