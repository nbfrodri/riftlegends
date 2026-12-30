import {
	type MatchContent,
	type MatchView,
	ROLES,
	type Side,
} from "@rift-legends/contracts";
import { QueryRejection } from "../server/dispatcher";
import { chemistryPair } from "./chemistry-pair";
import type { SeriesState } from "./series";

type Teams = MatchContent["teams"];

/** The pair behind the chemistry cause of a played game, from its lineups. */
function chemistryOf(teams: Teams, facts: MatchView["facts"]) {
	const started = facts.find((fact) => fact.type === "match.started");
	const ended = facts.find((fact) => fact.type === "match.ended");
	if (!started || !ended) return undefined;
	const chemistry = (side: Side) =>
		teams.find(({ id }) => id === started[side])?.chemistry ?? [];
	// Blue's five, then red's.
	const ids = ended.players.map(({ player }) => player);
	return chemistryPair(
		{ blue: chemistry("blue"), red: chemistry("red") },
		{ blue: ids.slice(0, ROLES.length), red: ids.slice(ROLES.length) },
	);
}

/**
 * The `match.view` query: the facts a played game emitted and the map minute
 * by minute, so the screen can replay it without simulating again (plan 09,
 * Q3 and Q4). With the teams it was played with, also the pair its chemistry
 * cause names (#1784).
 */
export const viewMatch = (
	state: Pick<SeriesState, "matches" | "maps"> & {
		readonly match?: Pick<MatchContent, "teams"> | null;
	},
	params: { game: number },
): MatchView | QueryRejection => {
	const facts = state.matches[params.game - 1];
	if (!facts) {
		return new QueryRejection({
			code: "game-not-played",
			params: { game: params.game },
		});
	}
	const snapshots = state.maps[params.game - 1] ?? [];
	const chemistry = chemistryOf(
		state.match?.teams ?? [],
		facts as MatchView["facts"],
	);
	return {
		game: params.game,
		facts,
		snapshots,
		...(chemistry && { chemistry }),
	} as MatchView;
};
