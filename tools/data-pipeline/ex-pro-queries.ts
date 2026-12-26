import type { CargoRow, Client } from "./client.ts";
import { exProLeagueNames } from "./ex-pro-leagues.ts";
import { closedYear, firstOfficialYear } from "./legend-queries.ts";
import { hashLink } from "./normalization.ts";
import { acquirePlayerClubs } from "./player-careers.ts";
import { inList } from "./queries.ts";
import { secondDivisions } from "./scope.ts";

export interface ExProSource {
	/** Everyone alive without a team on Leaguepedia and with a birth date. */
	people: CargoRow[];
	/** Official games of everybody, by link, page and year, in any league. */
	clubs: CargoRow[];
	/** Sums by year, league, player, role, team and result. */
	stats: CargoRow[];
	/** Games and finals in top leagues, for the career of each year. */
	games: CargoRow[];
	finals: CargoRow[];
}

/**
 * Living people without a team. `IsRetired` stays in the cache but is not published:
 * the file only tells the last year of each one.
 */
const acquirePeople = (client: Client) =>
	client.cargo(
		"Players=P",
		"P.OverviewPage=Link,P.Birthdate=Birthdate,P.Country=Country,P.NationalityPrimary=NationalityPrimary,P.IsRetired=IsRetired",
		"(P.Team IS NULL OR P.Team='') AND P.Birthdate IS NOT NULL AND P.Deathdate IS NULL",
		"P.OverviewPage",
		{ cacheRow: hashLink },
	);

const unofficial = secondDivisions.flatMap((row) =>
	row.unofficial ? row.name : [],
);

/** A field Leaguepedia fills in some games only, with the games that have it. */
const partial = (column: string, name: string) =>
	`SUM(SP.${column})=${name},COUNT(SP.${column})=${name}Games`;

async function acquireStats(client: Client, year: number) {
	const group = "T.League,SP.Link,SP.Role,SP.Team,SP.PlayerWin,T.IsPlayoffs";
	const fields = [
		"T.League=League,SP.Link=Link,SP.Role=Role,SP.Team=Team,SP.PlayerWin=Won,T.IsPlayoffs=Playoffs",
		"COUNT(*)=Games,MAX(G.DateTime_UTC)=LastGame,SUM(G.Gamelength_Number)=Minutes,SUM(SP.TeamKills)=TeamKills",
		"SUM(SP.Kills)=K,SUM(SP.Deaths)=D,SUM(SP.Assists)=A,SUM(SP.CS)=CS",
		partial("Gold", "Gold"),
		partial("DamageToChampions", "Damage"),
		partial("VisionScore", "Vision"),
		"GROUP_CONCAT(SP.Champion)=Picks",
	];
	const rows = await client.cargo(
		"ScoreboardPlayers=SP,ScoreboardGames=G,Tournaments=T",
		fields.join(","),
		`T.Year='${year}' AND (T.IsOfficial='1' OR ${inList("T.League", unofficial)}) AND T.TournamentLevel<>'Showmatch' AND ${inList("T.League", exProLeagueNames)}`,
		group,
		{
			join_on: "SP.GameId=G.GameId,G.OverviewPage=T.OverviewPage",
			group_by: group,
			cacheRow: hashLink,
		},
	);
	return rows.map((row) => ({ ...row, Year: String(year) }));
}

/** Each client keeps its own cache; `careers` and `legends` are already there. */
export async function acquireExPros(
	clients: { own: Client; careers: Client; legends: Client },
	season: number,
): Promise<ExProSource> {
	const source: ExProSource = {
		people: await acquirePeople(clients.own),
		clubs: [],
		stats: [],
		games: [],
		finals: [],
	};
	for (let year = firstOfficialYear; year <= season; year++) {
		source.clubs.push(...(await acquirePlayerClubs(clients.careers, year)));
		source.stats.push(...(await acquireStats(clients.own, year)));
		// The career of a year only counts the seasons before it.
		if (year === season) continue;
		const closed = await closedYear(clients.legends, year);
		source.games.push(...closed.games);
		source.finals.push(...closed.finals);
	}
	return source;
}
