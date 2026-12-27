import {
	ROLES,
	type StatSums,
	type TeamStatSums,
} from "@rift-legends/contracts";
import type { SummaryGame } from "../draft/summary";
import {
	addStatSumsInto,
	addTeamStatSumsInto,
	type EndedGame,
	gameSums,
} from "../stats/sums";
import { playerOfGame } from "./awards";
import type { SplitRoster } from "./history";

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
	readonly games: readonly SummaryGame[];
	readonly players: readonly Omit<PlayerStats, "year" | "competition">[];
	readonly teams: readonly Omit<TeamStats, "year" | "competition">[];
}

type PendingPlayer = PendingGames["players"][number];
type PendingTeam = PendingGames["teams"][number];
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

const playerKey = ({ player, role, champion }: PendingPlayer) =>
	JSON.stringify([player, role, champion]);

/** Adds `b`'s sums to `target` in place. */
function addPlayerInto(target: Mutable<PendingPlayer>, b: PendingPlayer) {
	addStatSumsInto(target, b);
	target.participation += b.participation;
	target.rating += b.rating;
}

/** Adds `b`'s sums to `target` in place. */
const addTeamInto = (target: Mutable<PendingTeam>, b: TeamStatSums) =>
	addTeamStatSumsInto(target, b);

/**
 * The games of a series not recorded yet, one mutable row per player, role
 * and champion and per team: a fold adds every game in place and turns them
 * back into arrays only for the context it hands on.
 */
export class WaitingGames {
	private games: SummaryGame[];
	private players = new Map<string, Mutable<PendingPlayer>>();
	private teams = new Map<string, Mutable<PendingTeam>>();

	constructor(pending: PendingGames | undefined) {
		this.games = [...(pending?.games ?? [])];
		for (const row of pending?.players ?? [])
			this.players.set(playerKey(row), { ...row });
		for (const row of pending?.teams ?? [])
			this.teams.set(row.team, { ...row });
	}

	/** Adds the sums of one more game. */
	add(game: EndedGame) {
		this.games.push({ winner: game.winner, lines: game.players });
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
			games: this.games,
			players: [...this.players.values()],
			teams: [...this.teams.values()],
		};
	}

	/** Hands the rows waiting to their series and forgets them. */
	take() {
		const rows = {
			games: this.games,
			players: [...this.players.values()],
			teams: [...this.teams.values()],
		};
		this.clear();
		return rows;
	}

	clear() {
		this.games = [];
		this.players.clear();
		this.teams.clear();
	}
}

/** Games acquire their competition only when their series is recorded. */
function addRosters(
	rows: Map<string, SplitRoster>,
	games: readonly SummaryGame[],
	{
		year,
		competition,
		split,
	}: Pick<SplitRoster, "year" | "competition" | "split">,
) {
	for (const game of games) {
		const { lines, winner } = game;
		const best = playerOfGame(game)?.player;
		lines.forEach(({ player, team, ...line }, i) => {
			const role =
				lines.length === 2 * ROLES.length
					? (ROLES[i % ROLES.length] ?? "")
					: "";
			const key = JSON.stringify([
				year,
				competition,
				split,
				team,
				player,
				role,
			]);
			const row = rows.get(key) ?? {
				year,
				competition,
				split,
				team,
				player,
				role,
				games: 0,
				wins: 0,
				best: 0,
				rating: 0,
				kills: 0,
				deaths: 0,
				assists: 0,
			};
			row.games++;
			row.rating += line.rating;
			row.kills += line.kills;
			row.deaths += line.deaths;
			row.assists += line.assists;
			if (team === winner) row.wins++;
			if (player === best) row.best++;
			rows.set(key, row);
		});
	}
}

/** Series and games two teams won against each other; `teams` in sorted order. */
export interface HeadToHead {
	readonly year: number;
	readonly teams: readonly [string, string];
	readonly series: readonly [number, number];
	readonly games: readonly [number, number];
}

type Pair<T> = readonly [T, T];
export interface SeriesRecorded {
	stage: string;
	winner: string;
	competition: string;
	day: number;
	teams: Pair<string>;
	score: Pair<number>;
}

/** Accumulate each recorded series once, regardless of command boundaries. */
export class SeriesTotals {
	private rosters = new Map<string, SplitRoster>();
	private players = new Map<string, PlayerStats>();
	private teamRows = new Map<string, TeamStats>();
	private headToHead = new Map<string, HeadToHead>();

	add(
		year: number,
		recorded: SeriesRecorded,
		series: PendingGames,
		split: string,
	) {
		const { competition } = recorded;
		const { players, teamRows, headToHead, rosters } = this;
		addRosters(rosters, series.games, { year, competition, split });
		for (const row of series.players) {
			const key = JSON.stringify([year, competition, playerKey(row)]);
			const before = players.get(key);
			if (before) addPlayerInto(before, row);
			else players.set(key, { year, competition, ...row });
		}
		for (const row of series.teams) {
			const key = JSON.stringify([year, competition, row.team]);
			const before = teamRows.get(key);
			if (before) addTeamInto(before, row);
			else teamRows.set(key, { year, competition, ...row });
		}
		const flip = recorded.teams[0] > recorded.teams[1];
		const order = <T>([a, b]: Pair<T>): Pair<T> => (flip ? [b, a] : [a, b]);
		const teams = order(recorded.teams);
		const score = order(recorded.score);
		const key = JSON.stringify([year, ...teams]);
		const before = headToHead.get(key);
		const [seriesA, seriesB] = before?.series ?? [0, 0];
		const [gamesA, gamesB] = before?.games ?? [0, 0];
		headToHead.set(key, {
			year,
			teams,
			series:
				score[0] > score[1] ? [seriesA + 1, seriesB] : [seriesA, seriesB + 1],
			games: [gamesA + score[0], gamesB + score[1]],
		});
	}
	rows() {
		const { players, teamRows, headToHead, rosters } = this;
		return {
			rosters: [...rosters.values()],
			players: [...players.values()],
			teams: [...teamRows.values()],
			headToHead: [...headToHead.values()],
		};
	}
}
