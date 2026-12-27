import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { useMemo } from "react";
import { useCoreQuery } from "../core";
import { useRealBlock } from "../draft/real-content";
import { useDraftSession } from "../draft/session";
import { LEAGUES } from "../draft/setup-screen";
import { databasePlayers } from "./database-filters";

// The players and teams of the content (#443), for the Database and the
// Market (#719). Needs a `DraftSessionProvider`.

const noFact = () => false;

const leagueRank = (league = "") =>
	LEAGUES.includes(league) ? LEAGUES.indexOf(league) : LEAGUES.length;

export function useContentDatabase(scouting = false) {
	const { sessionId, content, options } = useDraftSession();
	const block = useRealBlock(sessionId);
	/** The real content is chosen but the asset cache cannot show it yet. */
	const blocked = content === "real" && block !== null;
	const query = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "content.database",
			sessionId,
			params: { content, ...(scouting && { scouting }) },
		},
		{ affectedBy: noFact, enabled: !blocked },
	);
	/** By league, then by seed. */
	const teams = useMemo(
		() =>
			[...(query.data?.teams ?? [])].sort(
				(a, b) =>
					leagueRank(a.league) - leagueRank(b.league) || a.seed - b.seed,
			),
		[query.data],
	);
	const players = useMemo(
		() => (query.data ? databasePlayers(query.data) : []),
		[query.data],
	);
	const championNames = useMemo(
		() => new Map(options.champions.map((c) => [c.id, c.name])),
		[options.champions],
	);
	return {
		/** `"checking"` while the cache is read; nothing to say yet. */
		block,
		blocked,
		data: query.data,
		error: query.error,
		teams,
		players,
		championNames,
	};
}
