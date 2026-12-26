import type { CargoRow, Client } from "./client.ts";
import { historical } from "./legends.ts";
import { hashLink } from "./normalization.ts";
import { inList } from "./queries.ts";
import { internationalLeagues } from "./scope.ts";

/** Leaguepedia has no official games before it. */
export const firstOfficialYear = 2011;

export async function closedYear(client: Client, year: number) {
	const where = `T.Year='${year}' AND T.IsOfficial='1' AND T.TournamentLevel='Primary' AND ${inList("T.League", [...historical.keys(), ...internationalLeagues])}`;
	const group = "SP.Link,T.League,SP.Role";
	const games = await client.cargo(
		"ScoreboardPlayers=SP,Tournaments=T",
		"SP.Link=Link,T.League=League,SP.Role=Role,COUNT(*)=Games,SUM(SP.Kills)=K,SUM(SP.Deaths)=D,SUM(SP.Assists)=A,SUM(SP.CS)=CS,SUM(SP.Gold)=Gold,GROUP_CONCAT(DISTINCT T.OverviewPage)=Pages",
		where,
		group,
		{
			group_by: group,
			join_on: "SP.OverviewPage=T.OverviewPage",
			cacheRow: hashLink,
		},
	);
	const results = "TP.Link,T.OverviewPage,TR.Place_Number,TP.Role";
	const finals = await client.cargo(
		"TournamentPlayers=TP,TournamentResults=TR,Tournaments=T",
		"TP.Link=Link,T.OverviewPage=Page,T.League=League,TR.Place_Number=Place,TP.Role=Role",
		`${where} AND TR.Place_Number IN ('1','2') AND (T.OverviewPage LIKE '%Playoffs%' OR T.OverviewPage LIKE '%Season Finals%' OR ${inList("T.League", internationalLeagues)})`,
		results,
		{
			group_by: results,
			join_on: "TP.PageAndTeam=TR.PageAndTeam,TP.OverviewPage=T.OverviewPage",
			cacheRow: hashLink,
		},
	);
	const date = (row: CargoRow) => ({ ...row, Year: String(year) });
	return { games: games.map(date), finals: finals.map(date) };
}
export interface LegendSurvey {
	games: CargoRow[];
	finals: CargoRow[];
	people: CargoRow[];
}

export async function acquireSurvey(
	client: Client,
	season: number,
): Promise<LegendSurvey> {
	if (!Number.isSafeInteger(season) || season < 2013 || season > 9999)
		throw new Error("Invalid legend season");
	// The last two seasons only affect eligibility, never a prime.
	const games: CargoRow[] = [],
		finals: CargoRow[] = [];
	for (let year = firstOfficialYear; year < season - 1; year++) {
		const closed = await closedYear(client, year);
		games.push(...closed.games);
		finals.push(...closed.finals);
	}
	// Current team, role and final official appearance form a season-specific
	// snapshot. Fewer than 30 official games cannot yield a qualifying prime.
	// Showmatches and events without a league are not a last season: they
	// would ask for picks no competition holds.
	const people = await client.cargo(
		"ScoreboardPlayers=SP,Tournaments=T,Players=P",
		"P.OverviewPage=Link,P.Residency=Residency,P.Birthdate=Birthdate,P.Team=Team,P.Role=Role,MAX(T.Year)=LastYear,GROUP_CONCAT(DISTINCT CONCAT(T.Year,'|',T.League))=Leagues",
		`T.IsOfficial='1' AND T.TournamentLevel<>'Showmatch' AND T.League<>'' AND T.Year<='${season}'`,
		"P.OverviewPage",
		{
			join_on: "SP.OverviewPage=T.OverviewPage,SP.Link=P.OverviewPage",
			group_by: "P.OverviewPage",
			having: "COUNT(*)>=30",
			cacheRow: hashLink,
		},
	);
	return { games, finals, people };
}
