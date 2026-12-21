import type { Client } from "./client.ts";
import { person } from "./normalization.ts";

export function acquireLegendStats(
	client: Client,
	year: number,
	leagues: readonly string[],
) {
	const group = "T.League,SP.Link,SP.Role,SP.Team,SP.PlayerWin,T.IsPlayoffs";
	return client.cargo(
		"ScoreboardPlayers=SP,ScoreboardGames=G,Tournaments=T",
		"T.League=League,SP.Link=Link,SP.Role=Role,T.IsPlayoffs=Playoffs,COUNT(*)=Games,SUM(G.Gamelength_Number)=Minutes,SUM(SP.DamageToChampions)=Damage,SUM(SP.VisionScore)=Vision,SUM(SP.TeamKills)=TeamKills,SP.PlayerWin=Won,SP.Team=Team,GROUP_CONCAT(SP.Champion)=Picks",
		`T.Year='${year}' AND T.IsOfficial='1' AND T.TournamentLevel='Primary' AND T.League IN (${leagues.map((name) => `'${name}'`).join(",")})`,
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
