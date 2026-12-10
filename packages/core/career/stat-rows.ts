import type { StatSums, TeamStatSums } from "@rift-legends/contracts";
import {
	addStatSums,
	addTeamStatSums,
	type EndedGame,
	gameSums,
} from "../stats/sums";

// The stat rows of the career projections (plan 42, E5): the sums of each
// player and team per competition, and the games of a series waiting for
// its `competition.seriesRecorded` (J2).

/**
 * A player's games in one role with one champion, in one competition of a
 * season (plan 42, §3.3); everything is a sum.
 */
export type PlayerStats = {
	readonly year: number;
	readonly competition: string;
	readonly player: string;
	readonly role: string;
	readonly champion: string;
	/** Sum of the shares of the team's kills, per 10,000 each game. */
	readonly participation: number;
	/** Sum of the game ratings. */
	readonly rating: number;
} & StatSums;

/** A team's games in one competition of a season (plan 42, §3.3). */
export type TeamStats = {
	readonly year: number;
	readonly competition: string;
	readonly team: string;
} & TeamStatSums;

/** Sums of games waiting for the competition of their series. */
export interface PendingGames {
	readonly players: readonly Omit<PlayerStats, "year" | "competition">[];
	readonly teams: readonly Omit<TeamStats, "year" | "competition">[];
}

type PendingPlayer = PendingGames["players"][number];
type PendingTeam = PendingGames["teams"][number];

export const playerKey = ({ player, role, champion }: PendingPlayer) =>
	JSON.stringify([player, role, champion]);

/** `pending` with the sums of one more game added. */
export function addGame(pending: PendingGames | undefined, game: EndedGame) {
	const players = new Map(
		(pending?.players ?? []).map((row) => [playerKey(row), row]),
	);
	const teams = new Map((pending?.teams ?? []).map((row) => [row.team, row]));
	const sums = gameSums(game);
	for (const { team: _team, sums: line, ...key } of sums.players) {
		const row: PendingPlayer = { ...key, ...line };
		const before = players.get(playerKey(row));
		players.set(playerKey(row), before ? addPlayer(before, row) : row);
	}
	for (const { team, sums: line } of sums.teams) {
		const before = teams.get(team);
		teams.set(
			team,
			before ? addTeam(before, { team, ...line }) : { team, ...line },
		);
	}
	return { players: [...players.values()], teams: [...teams.values()] };
}

export const addPlayer = <T extends PendingPlayer>(
	a: T,
	b: PendingPlayer,
): T => ({
	...a,
	...addStatSums(a, b),
	participation: a.participation + b.participation,
	rating: a.rating + b.rating,
});

export const addTeam = <T extends PendingTeam>(a: T, b: PendingTeam): T => ({
	...a,
	...addTeamStatSums(a, b),
});
