import type { CargoRow, Client } from "./client.ts";
import { awardNames } from "./honours.ts";
import { firstOfficialYear } from "./legend-queries.ts";
import { historical } from "./legends.ts";
import { hashPlayer, person } from "./normalization.ts";
import { inList } from "./queries.ts";
import { domesticLeagues, internationalLeagues } from "./scope.ts";

/** The main leagues of `history.json`, also under the names they had before. */
const honourLeagues = [
	...new Set([
		...domesticLeagues,
		...historical.keys(),
		...internationalLeagues,
	]),
];

/** Awards of the first MSI, that Leaguepedia names in their own way. */
export const tournamentMvpNames = ["MSI MVP", "MVP"];

/** The name of a game says no more than a nick either. */
const hashNamed = (row: CargoRow) => ({
	...hashPlayer(row),
	Name: row.Name ? person(row.Name).name : null,
});

/**
 * A year of official competitions: their phases, the place of each team in each
 * one, who played each phase for which team, in which role and under which
 * name, and the awards. A person can be filed
 * under several links, so each one brings the page it leads to. No query
 * names a player.
 */
async function acquireHonourYear(client: Client, year: number) {
	const official = `T.Year='${year}' AND T.IsOfficial='1' AND T.TournamentLevel='Primary' AND ${inList("T.League", honourLeagues)}`;
	const phases = await client.cargo(
		"Tournaments=T",
		"T.OverviewPage=Phase,T.League=League,T.Year=Year,T.Split=Split,T.Date=Ends,T.IsPlayoffs=Playoffs,T.IsQualifier=Qualifier",
		official,
		"T.OverviewPage",
	);
	// Results of an event in two phases are filed under the event: only their
	// key, the one of the rosters, tells the phase.
	const byPlace =
		"T.OverviewPage,TR.Place_Number,TR.Place,TP.Team,TR.LastOutcome,TR.LastResult";
	const places = await client.cargo(
		"TournamentPlayers=TP,TournamentResults=TR,Tournaments=T",
		"T.OverviewPage=Phase,TR.Place_Number=Place,TR.Place=Places,TP.Team=Team,TR.LastOutcome=Outcome,TR.LastResult=Result",
		`${official} AND TR.Place_Number IS NOT NULL`,
		byPlace,
		{
			group_by: byPlace,
			join_on: "TP.PageAndTeam=TR.PageAndTeam,TP.OverviewPage=T.OverviewPage",
		},
	);
	const byPlayer =
		"SP.OverviewPage,SP.Team,SP.Link,PR.OverviewPage,SP.Role,SP.Name";
	const played = await client.cargo(
		"ScoreboardPlayers=SP,Tournaments=T,PlayerRedirects=PR",
		"SP.OverviewPage=Phase,SP.Team=Team,SP.Link=Link,PR.OverviewPage=Page,SP.Role=Role,SP.Name=Name,COUNT(DISTINCT SP.GameId)=Games",
		official,
		byPlayer,
		{
			group_by: byPlayer,
			join_on: "SP.OverviewPage=T.OverviewPage,SP.Link=PR.AllName",
			cacheRow: hashNamed,
		},
	);
	// This table leaves its own Link empty: Player holds the page.
	const byAward =
		"T.OverviewPage,IA.Display,IA.Player,PR.OverviewPage,T.League,T.IsPlayoffs";
	const awards = await client.cargo(
		"IndividualAchievements=IA,Tournaments=T,PlayerRedirects=PR",
		"T.OverviewPage=Phase,IA.Display=Display,IA.Player=Link,PR.OverviewPage=Page,T.League=League,T.IsPlayoffs=Playoffs",
		`${official} AND ${inList("IA.Display", [...awardNames, ...tournamentMvpNames])}`,
		byAward,
		{
			group_by: byAward,
			join_on: "IA.OverviewPage=T.OverviewPage,IA.Player=PR.AllName",
			cacheRow: hashPlayer,
		},
	);
	return { phases, places, played, awards };
}

export type HonourYear = Record<
	keyof Awaited<ReturnType<typeof acquireHonourYear>>,
	readonly CargoRow[]
>;

/** Every year with official games up to `season`, the one in play. */
export async function acquireHonours(client: Client, season: number) {
	const years: HonourYear[] = [];
	for (let year = firstOfficialYear; year <= season; year++)
		years.push(await acquireHonourYear(client, year));
	return years;
}
