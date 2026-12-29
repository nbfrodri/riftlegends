import type { MatchEndedLine } from "@rift-legends/contracts";
import type { Emitted } from "../server/dispatcher";

/**
 * What a record keeps of a player's line in `match.ended`: what the summary,
 * the team profile, the pick records and the check of a replay read. The rest
 * is only in the facts, which the projections sum (#1332). A record saved
 * before keeps the whole line.
 */
type GameLine = Pick<
	MatchEndedLine,
	| "player"
	| "team"
	| "champion"
	| "kills"
	| "deaths"
	| "assists"
	| "gold"
	| "damage"
	| "participation"
	| "rating"
>;

const recordedLine = ({
	player,
	team,
	champion,
	kills,
	deaths,
	assists,
	gold,
	damage,
	participation,
	rating,
}: MatchEndedLine): GameLine => ({
	player,
	team,
	champion,
	kills,
	deaths,
	assists,
	gold,
	damage,
	participation,
	rating,
});

/** A game of a series record: its result and its lines. */
export interface RecordedGame {
	readonly winner: string;
	readonly duration: number;
	readonly lines: readonly GameLine[];
}

/** The games of a series, from the `match.ended` of its facts. */
export const gamesOf = (facts: readonly Emitted[]): RecordedGame[] =>
	facts.flatMap((fact) =>
		fact.type === "match.ended"
			? [
					{
						winner: fact.winner as string,
						duration: fact.duration as number,
						lines: (fact.players as readonly MatchEndedLine[]).map(
							recordedLine,
						),
					},
				]
			: [],
	);
