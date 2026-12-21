import type { CargoRow, Client } from "./client.ts";
import { internationalLeagues } from "./history.ts";
import { legendPickExceptions } from "./legend-exceptions.ts";
import { leagueId } from "./legends.ts";
import { person } from "./normalization.ts";
import { compare, inList } from "./queries.ts";
import { secondDivisions } from "./scope.ts";

export function acquireLegendStats(
	client: Client,
	year: number,
	leagues: readonly string[],
) {
	const group = "T.League,SP.Link,SP.Role,SP.Team,SP.PlayerWin,T.IsPlayoffs";
	return client.cargo(
		"ScoreboardPlayers=SP,ScoreboardGames=G,Tournaments=T",
		"T.League=League,SP.Link=Link,SP.Role=Role,T.IsPlayoffs=Playoffs,COUNT(*)=Games,SUM(G.Gamelength_Number)=Minutes,SUM(SP.DamageToChampions)=Damage,SUM(SP.VisionScore)=Vision,SUM(SP.TeamKills)=TeamKills,SP.PlayerWin=Won,SP.Team=Team,GROUP_CONCAT(SP.Champion)=Picks",
		`T.Year='${year}' AND T.IsOfficial='1' AND T.TournamentLevel='Primary' AND ${inList("T.League", leagues)}`,
		group,
		{
			join_on: "SP.GameId=G.GameId,G.OverviewPage=T.OverviewPage",
			group_by: group,
			cacheRow: (row) => ({
				...row,
				Link: row.Link ? person(row.Link).id : null,
			}),
		},
	);
}

export const otherLeagues = new Set<string>([
	...internationalLeagues,
	...secondDivisions.map((d) => d.name),
	"NA Academy League",
	"LoL Secondary Pro League",
	"North America Challenger Series",
	"Europe Challenger Series",
	"EMEA Masters",
	"European Masters",
	"Liga Latinoamerica",
	"Garena Premier League",
	...legendPickExceptions.map((row) => row.league),
]);

// Last seasons in academies and other competitions, plus international
// appearances in the two pool years. Only query missing league/year pairs.
export async function acquireOtherPicks(client: Client, games: CargoRow[]) {
	const missing = new Map<number, Set<string>>();
	for (const { League, Year } of games) {
		if (!League || leagueId(League, Number(Year))) continue;
		if (!otherLeagues.has(League) || !Number.isSafeInteger(Number(Year)))
			throw new Error("Unknown league or year for picks");
		const names = missing.get(Number(Year)) ?? new Set<string>();
		names.add(League);
		missing.set(Number(Year), names);
	}
	if (!missing.size) return [];
	const pairs = [...missing]
		.sort(([a], [b]) => a - b)
		.map(
			([year, names]) =>
				`(T.Year='${year}' AND ${inList("T.League", [...names].sort(compare))})`,
		);
	const group = "T.Year,SP.Link";
	return client.cargo(
		"ScoreboardPlayers=SP,Tournaments=T",
		"T.Year=Year,SP.Link=Link,COUNT(*)=Games,GROUP_CONCAT(SP.Champion)=Picks",
		`T.IsOfficial='1' AND (${pairs.join(" OR ")})`,
		group,
		{
			group_by: group,
			join_on: "SP.OverviewPage=T.OverviewPage",
			cacheRow: (row) => ({
				...row,
				Link: row.Link ? person(row.Link).id : null,
			}),
		},
	);
}
