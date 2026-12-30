import {
	type PastTitle,
	type RealPastTitles,
	realPastTitles,
} from "@rift-legends/contracts/real-past-titles";
import type { CargoRow, Client } from "./client.ts";
import { presentClub } from "./club-names.ts";
import { type Competition, competitionsOf } from "./competitions.ts";
import type { HonourYear } from "./honour-queries.ts";
import { person, required, roleOf } from "./normalization.ts";
import { honourPlayers } from "./packed-honours.ts";
import { awardsOf, playersOf } from "./player-honours.ts";
import { compare, provenanceOf, serializeRows } from "./queries.ts";

// Plan 27, R5 and R6 (#2220, #2133): every title since 2011 as the history of
// a career shows it, with all who played it and where each club finished.

type Squad = PastTitle["champion"]["squad"];
type Player = Squad[number];
type PersonOf = (row: CargoRow) => string;

const roles = ["top", "jungle", "mid", "bot", "support"] as const;

/** Games of `rows`, in the phase that gave the title and in all of them. */
function gamesOf(rows: readonly CargoRow[], deciding: string | undefined) {
	const count = (own: readonly CargoRow[]) =>
		own.reduce((sum, { Games }) => sum + Number(Games), 0);
	return {
		last: count(rows.filter(({ Phase }) => Phase === deciding)),
		all: count(rows),
	};
}

/** Those who played for `team`: in each role, first who played the most at the end. */
function squadOf(
	competition: Competition,
	team: string,
	played: readonly CargoRow[],
	personOf: PersonOf,
): Squad {
	const [deciding] = competition.phases;
	const mostPlayed = <T>(rows: readonly CargoRow[], of: (row: CargoRow) => T) =>
		[...Map.groupBy(rows, of)]
			.map(([value, own]) => ({ value, ...gamesOf(own, deciding) }))
			.sort((a, b) => b.last - a.last || b.all - a.all);
	const rows = playersOf(competition, team, played);
	return mostPlayed(rows, personOf)
		.flatMap(({ value: id, all }): Player[] => {
			const own = rows.filter((row) => personOf(row) === id);
			const [role] = mostPlayed(own, ({ Role }) => roleOf(Role ?? undefined));
			const [name] = mostPlayed(own, (row) => required(row, "Name"));
			return role?.value && name ? [[id, name.value, role.value, all]] : [];
		})
		.sort(([, , a], [, , b]) => roles.indexOf(a) - roles.indexOf(b));
}

/** Clubs with a new name in the playoffs: Leaguepedia has the season under the old one. */
const nameInPlayoffs = new Map([
	["yoe Flash Wolves", "Flash Wolves"],
	["Ilha da Macacada Gaming", "Razer Pichau Gaming"],
]);

/**
 * Where each club finished: as the phase that gave the title left them and
 * then, behind, who was only in the ones before it.
 */
function placesIn(
	{ phases }: Competition,
	places: readonly CargoRow[],
): PastTitle["places"] {
	const finished = new Map<string, number>();
	const isPlaced = (team: string) =>
		finished.has(team) || finished.has(nameInPlayoffs.get(team) ?? team);
	for (const phase of phases) {
		const left = places
			.filter(({ Phase, Team }) => Phase === phase && !isPlaced(Team ?? ""))
			.sort((a, b) => Number(a.Place) - Number(b.Place));
		const ahead = finished.size;
		for (const { Team, Place } of left) {
			const better = left.filter((row) => Number(row.Place) < Number(Place));
			finished.set(Team ?? "", ahead + better.length + 1);
		}
	}
	return [...finished].map(([team, place]) => [team, presentClub(team), place]);
}

function titleOf(
	competition: Competition,
	{ places, played, awards }: HonourYear,
	personOf: PersonOf,
): PastTitle[] {
	const { year, event, name, champion, runnerUp } = competition;
	if (!champion) return [];
	const finalist = (team: string) => ({
		...{ name: team, id: presentClub(team) },
		squad: squadOf(competition, team, played, personOf),
	});
	const best = awardsOf(competition, awards, personOf).find(
		({ award }) => award.award === "finalsMvp",
	);
	return [
		{
			...{ year, event, name, champion: finalist(champion) },
			...(runnerUp && { runnerUp: finalist(runnerUp) }),
			...(best && { mvp: best.id }),
			places: placesIn(competition, places),
		},
	];
}

/**
 * Every title of `years`, oldest first. Whoever played has the id of the
 * content if it is one of `ids`, and otherwise the one of their page.
 */
export function buildPastTitles(
	years: readonly HonourYear[],
	ids: readonly string[],
): PastTitle[] {
	const playerOf = honourPlayers(years, ids);
	const personOf = (row: CargoRow) =>
		playerOf(row) ?? person(row.Page ?? required(row, "Link")).id;
	return years.flatMap((rows) =>
		competitionsOf(rows.phases, rows.places)
			.sort((a, b) => compare(a.ends, b.ends) || compare(a.name, b.name))
			.flatMap((competition) => titleOf(competition, rows, personOf)),
	);
}

/** `past-titles.json`, from the same run as `player-honours.json`. */
export function pastTitlesText(
	client: Client,
	season: number,
	titles: readonly PastTitle[],
) {
	const { queries: _queries, ...provenance } = provenanceOf(client.queries);
	return serializeRows({ provenance, season, titles });
}

/** Reads past-titles.json; throws on a malformed file or an unknown field. */
export const parsePastTitles = (body: string): RealPastTitles =>
	realPastTitles.parse(JSON.parse(body));
