import {
	type PastTitle,
	type RealPastTitles,
	realPastTitles,
} from "@rift-legends/contracts/real-past-titles";
import type { CargoRow, Client } from "./client.ts";
import { presentClub } from "./club-names.ts";
import { type Competition, competitionsOf } from "./competitions.ts";
import type { HonourYear } from "./honour-queries.ts";
import { groupBy, person, required, roleOf } from "./normalization.ts";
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

type Played = ReturnType<typeof gamesOf> & { own: readonly CargoRow[] };

const more = (a: Omit<Played, "own">, b: Omit<Played, "own">) =>
	b.last - a.last || b.all - a.all;

/**
 * One role for each of `five`, those in which they played the most between
 * them; none if they did not play the five roles.
 */
function rolesOf(five: readonly Played[], deciding: string | undefined) {
	let best: (Omit<Played, "own"> & { by: Map<Played, Player[2]> }) | undefined;
	function assign(at: number, sum: NonNullable<typeof best>) {
		const role = roles[at];
		if (!role) {
			if (!best || more(sum, best) < 0) best = sum;
			return;
		}
		for (const player of five) {
			if (sum.by.has(player)) continue;
			const { last, all } = gamesOf(
				player.own.filter(({ Role }) => roleOf(Role ?? "") === role),
				deciding,
			);
			if (!all) continue;
			const by = new Map(sum.by).set(player, role);
			assign(at + 1, { last: sum.last + last, all: sum.all + all, by });
		}
	}
	assign(0, { last: 0, all: 0, by: new Map() });
	return best?.by;
}

/**
 * Those who played for `team`: in each role, first who played the most at the
 * end. The five who played the most share the roles; the rest have their own.
 */
function squadOf(
	competition: Competition,
	team: string,
	played: readonly CargoRow[],
	personOf: PersonOf,
): Squad {
	const [deciding] = competition.phases;
	const mostPlayed = (rows: readonly CargoRow[], of: PersonOf) =>
		[...groupBy(rows, of).values()]
			.map((own) => ({ own, ...gamesOf(own, deciding) }))
			.sort(more);
	const mostOf = (rows: readonly CargoRow[], name: string) =>
		mostPlayed(rows, (row) => required(row, name))[0]?.own[0]?.[name] ?? "";
	const players = mostPlayed(playersOf(competition, team, played), personOf);
	const shared = rolesOf(players.slice(0, roles.length), deciding);
	return players
		.flatMap((player): Player[] => {
			const { own, all } = player;
			const role = shared?.get(player) ?? roleOf(mostOf(own, "Role"));
			return own[0] && role
				? [[personOf(own[0]), mostOf(own, "Name"), role, all]]
				: [];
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
