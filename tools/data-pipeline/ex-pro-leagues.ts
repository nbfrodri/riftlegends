import { historical, leagueId } from "./legends.ts";
import { compare } from "./queries.ts";
import {
	internationalLeagues,
	secondDivisions,
	type TopLeagueId,
} from "./scope.ts";

/** The second division China had until 2025: its points come from its data. */
export const lastChineseDivision = "LoL Development League";

const divisionOf = new Map(secondDivisions.map((row) => [row.name, row]));

/**
 * Leagues of other years, with the region they belong to today (plan 53,
 * §4.7). None is a top league, so their players get the points of the second
 * division of the region. The Latin American league that joined north and
 * south (2019-2024) had its studio in Mexico: it goes with the north.
 */
const formerLeagues = new Map<string, TopLeagueId>([
	["Challengers Korea", "LCK"],
	["LoL Secondary Pro League", "LPL"],
	["Europe Challenger Series", "LEC"],
	["LoL Continental League", "LEC"],
	["North America Challenger Series", "LCS"],
	["NA Academy League", "LCS"],
	["Copa Latinoamérica Norte", "LCS"],
	["Liga Latinoamérica Norte", "LCS"],
	["Liga Latinoamerica", "LCS"],
	["Copa Latinoamérica Sur", "CBLOL"],
	["Brazilian Challenger Circuit", "CBLOL"],
	["Circuit Brazilian League of Legends Academy", "CBLOL"],
	["Garena Premier League", "LCP"],
	["Oceanic Pro League", "LCP"],
	["LoL Circuit Oceania", "LCP"],
]);

/** Events of several leagues: their games count, but they rate nobody. */
const events = [
	...internationalLeagues,
	"League of Legends Championship of The Americas",
	"European Masters",
	"EMEA Masters",
];

export interface ExProLeague {
	/** Top league of its region today. */
	region: TopLeagueId;
	/** The league of today whose points it uses; none for a former league. */
	league?: string;
}

/** What a league of that year is today; none for an event or an unknown one. */
export function exProLeague(
	name: string,
	year: number,
): ExProLeague | undefined {
	const top = leagueId(name, year);
	if (top) return { region: top, league: top };
	const division = divisionOf.get(name);
	if (division && name !== lastChineseDivision)
		return { region: division.top, league: division.id };
	const region = division?.top ?? formerLeagues.get(name);
	return region && { region };
}

/** Every league and event whose games count, in a fixed order. */
export const exProLeagueNames: readonly string[] = [
	...new Set([
		...historical.keys(),
		...divisionOf.keys(),
		...formerLeagues.keys(),
		...events,
	]),
].sort(compare);
