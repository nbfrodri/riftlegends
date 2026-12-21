import { ageOn } from "@rift-legends/contracts/age";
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

const historical = new Map<string, string>([
	...leagues.map(({ name, id }) => [name, id] as const),
	["Europe League Championship Series", "LEC"],
	["North America League Championship Series", "LCS"],
	["LoL The Champions", "LCK"],
	["LoL Master Series", "LCP"],
	["Pacific Championship Series", "LCP"],
	["League of Legends Championship of The Americas North", "LCS"],
	["League of Legends Championship of The Americas South", "CBLOL"],
]);
export function leagueId(name: string) {
	return historical.get(name);
}

export function finalPoints(row: CargoRow) {
	if (
		/coach|analyst/i.test(row.Role ?? "") ||
		!["1", "2"].includes(row.Place ?? "")
	)
		return 0;
	const league = row.League ?? "";
	// Plan 53 counts results by Leaguepedia league, including Worlds regional finals.
	if (internationalLeagues.some((name) => name === league))
		return (league === "World Championship" ? 10 : 5) / Number(row.Place);
	return leagueId(league) && /Playoffs|Season Finals/i.test(row.Page ?? "")
		? 3 / Number(row.Place)
		: 0;
}
function ineligible(p: Candidate, season: number) {
	if (p.lastYear >= season - 1) return "recent";
	if (p.occupied) return p.occupied;
	if (p.team && p.role !== "Streamer" && p.role !== "Caster") return "team";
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
	return { points, status: points >= 25 ? "rule" : "points" };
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
interface LegendFile {
	provenance: {
		source: string;
		domain: string;
		attribution: string;
		licence: string;
		retrievedAt: string;
		queries: { url: string; retrievedAt: string }[];
	};
	players: {
		id: string;
		handle: string;
		primeYear: number;
		lastYear: number;
		games: number;
		mastery: unknown[];
	}[];
	checklist: Record<string, string>;
}
export function parseLegends(text: string) {
	const file = JSON.parse(text) as LegendFile;
	const p = file?.provenance;
	if (
		p?.source !== "Leaguepedia" ||
		p.domain !== "lol.fandom.com" ||
		p.licence !== "CC BY-SA 3.0" ||
		!p.attribution?.trim() ||
		!Number.isFinite(Date.parse(p.retrievedAt)) ||
		!Array.isArray(p.queries) ||
		!p.queries.length ||
		p.queries.some(
			(q) =>
				!q.url.startsWith("https://lol.fandom.com/api.php?") ||
				!Number.isFinite(Date.parse(q.retrievedAt)),
		)
	)
		throw new Error("Invalid legends provenance");
	if (
		!Array.isArray(file.players) ||
		!file.players.length ||
		new Set(file.players.map((row) => row.id)).size !== file.players.length
	)
		throw new Error("Invalid legends roster");
	return file;
}
