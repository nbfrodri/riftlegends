import type { DatabaseSync } from "node:sqlite";
import { ROLES, statSums, teamStatSums } from "@rift-legends/contracts";
import type { PlayerSums, TeamSums } from "@rift-legends/core";
import { z } from "zod";

// The stat sums of one season the stats queries read (plan 42, E6): the
// player and team projections (#731) added up over champions, read with
// `WHERE` on the key so no other season, competition or role is read (H5).

/** Which players' sums to read: some players, or a competition and role. */
export interface StatFilter {
	readonly players?: readonly string[] | undefined;
	readonly competition?: string | undefined;
	readonly role?: string | undefined;
}

const PLAYER_SUMS = Object.keys(statSums.shape);
const TEAM_SUMS = Object.keys(teamStatSums.shape);
const added = (sums: readonly string[]) =>
	sums.map((sum) => `SUM(${sum}) AS ${sum}`).join(", ");

const playerRow = z.object({
	league: z.string(),
	player: z.string(),
	role: z.enum(ROLES),
	...statSums.shape,
});
const teamRow = z.object({
	league: z.string(),
	team: z.string(),
	...teamStatSums.shape,
});

/**
 * Each player's sums of `year` per competition (as `league`) and role, every
 * champion added up, in the order of their keys.
 */
export function readStatSums(
	db: DatabaseSync,
	year: number,
	{ players, competition, role }: StatFilter,
): PlayerSums[] {
	if (players?.length === 0) return [];
	const where = ["year = ?"];
	const params: string[] = [];
	if (competition !== undefined) {
		where.push("competition = ?");
		params.push(competition);
	}
	if (role !== undefined) {
		where.push("role = ?");
		params.push(role);
	}
	if (players) {
		where.push(`player IN (${players.map(() => "?").join(", ")})`);
		params.push(...players);
	}
	return db
		.prepare(
			`SELECT competition AS league, player, role, ${added(PLAYER_SUMS)}
			FROM projections_players WHERE ${where.join(" AND ")}
			GROUP BY competition, player, role ORDER BY competition, player, role`,
		)
		.all(year, ...params)
		.map((row) => playerRow.parse(row));
}

/** Each team's sums of `year` in `competition` (as `league`), by team. */
export const readTeamSums = (
	db: DatabaseSync,
	year: number,
	competition: string,
): TeamSums[] =>
	db
		.prepare(
			`SELECT competition AS league, team, ${TEAM_SUMS.join(", ")}
			FROM projections_teams WHERE year = ? AND competition = ? ORDER BY team`,
		)
		.all(year, competition)
		.map((row) => teamRow.parse(row));
