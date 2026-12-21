import { ageOn } from "@rift-legends/contracts/age";
import {
	legendThreshold,
	realLegends,
} from "@rift-legends/contracts/real-legends";
import { byGames, pool } from "./champion-pool.ts";
import type { CargoRow } from "./client.ts";
import { internationalLeagues } from "./history.ts";
import { type LegendException, legendExceptions } from "./legend-exceptions.ts";
import { groupBy } from "./normalization.ts";
import { leagues } from "./scope.ts";
import { minPlayerGames } from "./season.ts";

interface Candidate {
	id: string;
	birthDate: string;
	lastYear: number;
	events: number;
	years: number[];
	finals: CargoRow[];
	team?: string;
	role?: string;
	occupied?: "staff" | "roster" | undefined;
}

export const historical = new Map<string, string>([
	...leagues.map(({ name, id }) => [name, id] as const),
	["Europe League Championship Series", "LEC"],
	["North America League Championship Series", "LCS"],
	["LoL The Champions", "LCK"],
	["LoL Master Series", "LCP"],
	["Pacific Championship Series", "LCP"],
	["League of Legends Championship of The Americas North", "LCS"],
	["League of Legends Championship of The Americas South", "CBLOL"],
]);
/** Top leagues that became second divisions, with their last top year. */
const lastTopYear = new Map([["Pacific Championship Series", 2024]]);

/** Snapshot league of a top league in that year, also under an old name. */
export function leagueId(name: string, year: number) {
	return year > (lastTopYear.get(name) ?? Infinity)
		? undefined
		: historical.get(name);
}

// Leaguepedia files regional and play-in pages under the same league.
const worldsMain =
	/^(?:Season [1-3]|\d{4}(?: Season)?) World Championship(?:\/Main Event)?$/i;

export function isInternational(league: string, page: string) {
	return league === "World Championship"
		? worldsMain.test(page)
		: internationalLeagues.some((name) => name === league);
}

export function finalPoints(row: CargoRow) {
	if (
		/coach|analyst/i.test(row.Role ?? "") ||
		!["1", "2"].includes(row.Place ?? "")
	)
		return 0;
	const league = row.League ?? "";
	if (isInternational(league, row.Page ?? ""))
		return (league === "World Championship" ? 10 : 5) / Number(row.Place);
	return leagueId(league, Number(row.Year)) &&
		/Playoffs|Season Finals/i.test(row.Page ?? "")
		? 3 / Number(row.Place)
		: 0;
}
function ineligible(p: Candidate, season: number) {
	if (p.lastYear >= season - 1) return "recent";
	if (p.occupied) return p.occupied;
	if (p.team && p.role !== "Streamer" && p.role !== "Caster") return "team";
	if (!p.birthDate) return "birthDate";
	if ((ageOn(p.birthDate, `${season}-01-01`) ?? Infinity) > 36) return "age";
	return undefined;
}
export function legendDecision(
	p: Candidate,
	season: number,
	exception: LegendException | undefined = legendExceptions.get(p.id),
) {
	const points =
		p.events +
		p.years.filter((n) => n >= 20).length +
		p.finals.reduce((total, row) => total + finalPoints(row), 0);
	const reason = ineligible(p, season);
	if (reason)
		return {
			points,
			status: reason,
			warning:
				exception?.action === "include" ? `${p.id}: ${reason}` : undefined,
		};
	if (exception)
		return {
			points,
			status: exception.action === "include" ? "exception" : "excluded",
		};
	return { points, status: points >= legendThreshold ? "rule" : "points" };
}
export function primeOf<
	T extends { year: number; games: number; level: number },
>(years: T[]) {
	return years
		.filter((row) => row.games >= minPlayerGames)
		.sort((a, b) => b.level - a.level || b.year - a.year)[0];
}
export function legendPool(
	picks: Map<number, string[]>,
	prime: number,
	last: number,
	season: number,
	known: Set<string>,
) {
	for (const year of new Set([prime, last]))
		if (!picks.get(year)?.length)
			throw new Error(`Missing champion picks in ${year}`);
	const played = [...new Set([prime, last])]
		.flatMap((year) => picks.get(year) ?? [])
		.filter((id) => known.has(id));
	const counts = Array.from(
		groupBy(played, (id) => id),
		([id, rows]): [string, number] => [id, rows.length],
	);
	const result = pool(counts.sort(byGames), []);
	return {
		...result,
		estimated: true,
		mastery: result.mastery.map(({ champion, value }) => ({
			champion,
			value: Math.max(40, value - 5 * (season - last)),
		})),
	};
}

export function parseLegends(text: string) {
	const result = realLegends.safeParse(JSON.parse(text));
	if (result.success) return result.data;
	if (result.error.issues.some((issue) => issue.path[0] === "provenance"))
		throw new Error("Invalid legends provenance");
	throw new Error("Invalid legends roster");
}
