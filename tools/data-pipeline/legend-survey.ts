import { parseBirthDate } from "./birthdate.ts";
import type { CargoRow } from "./client.ts";
import type { LegendSurvey } from "./legend-queries.ts";
import { otherLeagues } from "./legend-stats.ts";
import { finalPoints, leagueId, legendDecision } from "./legends.ts";
import { groupBy, idResolver } from "./normalization.ts";
import { compare } from "./queries.ts";
import { isInternational } from "./scope.ts";
import { minPlayerGames } from "./season.ts";

function playedEvents(games: CargoRow[]) {
	const events = new Map<string, Set<string>>();
	for (const game of games) {
		const { Year, League, Pages } = game;
		if (
			!Year ||
			!League ||
			!Pages?.split(",").some((page) => isInternational(League, page))
		)
			continue;
		const played = events.get(Year) ?? new Set<string>();
		played.add(League);
		events.set(Year, played);
	}
	return events;
}

/**
 * Cargo compares links without case, so the people query already counts
 * "imp" as "Imp". Rows from the other queries must name the same player.
 */
export function sameLinks(people: CargoRow[]) {
	const resolve = idResolver(people.flatMap((r) => r.Link ?? []));
	return (rows: CargoRow[]) =>
		rows.map((row) => {
			const id = row.Link ? resolve(row.Link) : undefined;
			return id && id !== row.Link ? { ...row, Link: id } : row;
		});
}

/**
 * The last official year may be in an academy or a minor league. Top leagues,
 * some of them second divisions later, already come with their games.
 */
function lastYearElsewhere(row: CargoRow): CargoRow[] {
	return (row.Leagues?.split(",") ?? []).flatMap((entry) => {
		const [Year, League] = entry.split("|");
		if (!Year || Year !== row.LastYear || !League) return [];
		return otherLeagues.has(League) && !leagueId(League, Number(Year))
			? [{ Year, League }]
			: [];
	});
}

/** One result per tournament: Cargo repeats it for each role of the player. */
function finalPerTournament(finals: CargoRow[]) {
	return Array.from(groupBy(finals, (r) => r.Page ?? "").values(), (rows) =>
		rows.reduce((best, row) =>
			finalPoints(row) > finalPoints(best) ? row : best,
		),
	);
}

const topLeague = (row: CargoRow) =>
	leagueId(row.League ?? "", Number(row.Year));

/** The seasons of a player in top leagues, from the games and the finals. */
export function topSeasons(
	games: CargoRow[],
	results: CargoRow[],
	events = playedEvents(games),
) {
	const top = games.filter(topLeague);
	const finals = finalPerTournament(results);
	return Array.from(
		groupBy(top, (r) => r.Year ?? ""),
		([y, lines]) => {
			const year = Number(y);
			const titles = finals.filter(
				(r) => r.Year === y && r.Place === "1" && finalPoints(r) > 0,
			);
			return {
				year,
				games: lines.reduce((n, r) => n + Number(r.Games), 0),
				titles: titles.filter(topLeague).length,
				internationalTitles: titles.filter((r) => !topLeague(r)).length,
				internationalEvents: events.get(y)?.size ?? 0,
			};
		},
	).sort((a, b) => a.year - b.year);
}

function candidate(
	row: CargoRow,
	topGames: CargoRow[],
	results: CargoRow[],
	occupied: "staff" | "roster" | undefined,
) {
	const id = row.Link ?? "";
	const games = [...topGames, ...lastYearElsewhere(row)];
	const finals = finalPerTournament(results);
	const events = playedEvents(games);
	const years = topSeasons(games, finals, events);
	return {
		id,
		handle: id.split("~")[0] ?? id,
		team: row.Team ?? "",
		role: row.Role ?? "",
		occupied,
		birthDate: parseBirthDate(row.Birthdate) ?? "",
		residency: row.Residency ?? "",
		lastYear: Number(row.LastYear),
		events: [...events.values()].reduce(
			(total, played) => total + played.size,
			0,
		),
		years: years.map((s) => s.games),
		finals,
		history: years,
		games,
		top: games.filter(topLeague),
	};
}
const controls =
	"Uzi Bang Bjergsen Smeb MaRin Mlxg Imp Ning Froggen Faker TheShy Rookie Doinb Rekkles Jankos Doublelift Maple Levi Deft Mata Clearlove Perkz xPeke brTT".split(
		" ",
	);
export function selection(
	survey: LegendSurvey,
	occupied: Map<string, "staff" | "roster">,
	season: number,
) {
	const byPlayer = (r: CargoRow) => r.Link ?? "";
	const canonical = sameLinks(survey.people);
	const contentId = idResolver(occupied.keys());
	const base = canonical(survey.games);
	const games = groupBy(base, byPlayer);
	const finals = groupBy(canonical(survey.finals), byPlayer);
	const decisions = survey.people
		.map((row) => {
			const id = byPlayer(row);
			const player = candidate(
				row,
				games.get(id) ?? [],
				finals.get(id) ?? [],
				occupied.get(contentId(id) ?? id),
			);
			const decision = legendDecision(player, season);
			if (decision.warning) console.warn(decision.warning);
			return { ...player, ...decision };
		})
		.sort((a, b) => b.points - a.points || compare(a.id, b.id));
	const checklist = Object.fromEntries(
		controls.map((name) => [
			name,
			decisions.find((p) => p.handle.toLowerCase() === name.toLowerCase())
				?.status ?? "missing",
		]),
	);
	const players = decisions
		.filter((p) => p.status === "rule" || p.status === "exception")
		.sort((a, b) => compare(a.id, b.id));
	return { players, checklist, base };
}
export type Selected = ReturnType<typeof selection>["players"][number];
export function seasonsFor(players: Selected[]) {
	const seasons = new Map<number, Set<string>>();
	for (const player of players) {
		const last = player.history.at(-1)?.year;
		for (const { year, games } of player.history) {
			if (games < minPlayerGames && year !== last) continue;
			const names = seasons.get(year) ?? new Set<string>();
			for (const row of player.top.filter((r) => Number(r.Year) === year))
				if (row.League) names.add(row.League);
			seasons.set(year, names);
		}
	}
	return [...seasons].sort(([a], [b]) => a - b);
}
