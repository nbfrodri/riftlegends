import type { Client } from "./client.ts";
import { inList } from "./queries.ts";
import { leagues } from "./scope.ts";

/**
 * The scoreboard rows of the official games of `season` before `through` (a
 * UTC day, so the query changes daily), shared by `data:summoners` and
 * `data:items`: the same query, so the second one reads the first one's
 * cache. Only champion, role, spells and items: no game, team or player
 * reaches the cache or the repo.
 */
export const proScoreboards = (
	client: Client,
	season: number,
	through: string,
) =>
	client.cargo(
		"ScoreboardPlayers=SP,Tournaments=T",
		"SP.Champion=Champion,SP.Role=Role,SP.IngameRole=IngameRole,SP.SummonerSpells=Spells,SP.Items=Items",
		`T.Year='${season}' AND T.IsOfficial='1' AND T.TournamentLevel='Primary' AND ${inList(
			"T.League",
			leagues.map(({ name }) => name),
		)} AND SP.DateTime_UTC < '${through}'`,
		"SP.GameId,SP.GameRoleId",
		{ join_on: "SP.OverviewPage=T.OverviewPage" },
	);
