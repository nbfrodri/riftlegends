import type { StatSums, TeamStatSums } from "@rift-legends/contracts";
import {
	addStatSumsInto,
	addTeamStatSumsInto,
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
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export const playerKey = ({ player, role, champion }: PendingPlayer) =>
	JSON.stringify([player, role, champion]);

/** Adds `b`'s sums to `target` in place. */
export function addPlayerInto(
	target: Mutable<PendingPlayer>,
	b: PendingPlayer,
) {
	addStatSumsInto(target, b);
	target.participation += b.participation;
	target.rating += b.rating;
}

/** Adds `b`'s sums to `target` in place. */
export const addTeamInto = (target: Mutable<PendingTeam>, b: TeamStatSums) =>
	addTeamStatSumsInto(target, b);

/**
 * The games of a series not recorded yet, one mutable row per player, role
 * and champion and per team: a fold adds every game in place and turns them
 * back into arrays only for the context it hands on.
 */
export class WaitingGames {
	private players = new Map<string, Mutable<PendingPlayer>>();
	private teams = new Map<string, Mutable<PendingTeam>>();

	constructor(pending: PendingGames | undefined) {
		for (const row of pending?.players ?? [])
			this.players.set(playerKey(row), { ...row });
		for (const row of pending?.teams ?? [])
			this.teams.set(row.team, { ...row });
	}

	/** Adds the sums of one more game. */
	add(game: EndedGame) {
		const sums = gameSums(game);
		for (const { team: _team, sums: line, ...key } of sums.players) {
			const row: PendingPlayer = { ...key, ...line };
			const before = this.players.get(playerKey(row));
			if (before) addPlayerInto(before, row);
			else this.players.set(playerKey(row), row);
		}
		for (const { team, sums: line } of sums.teams) {
			const before = this.teams.get(team);
			if (before) addTeamInto(before, line);
			else this.teams.set(team, { team, ...line });
		}
	}

	/** The rows waiting, as they go in the context; `undefined` when none. */
	toPending(): PendingGames | undefined {
		if (!this.players.size && !this.teams.size) return undefined;
		return {
			players: [...this.players.values()],
			teams: [...this.teams.values()],
		};
	}

	/** Hands the rows waiting to their series and forgets them. */
	take() {
		const rows = {
			players: [...this.players.values()],
			teams: [...this.teams.values()],
		};
		this.clear();
		return rows;
	}

	clear() {
		this.players.clear();
		this.teams.clear();
	}
}
