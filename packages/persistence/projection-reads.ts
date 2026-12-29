import type { DatabaseSync } from "node:sqlite";
import { careerViews } from "@rift-legends/contracts";
import type { Projections } from "@rift-legends/core";
import { readHistory, readHonours, readPlacings } from "./history";
import { readMail } from "./mail";
import { readWeeks } from "./news";
import {
	managerOf,
	pairRow,
	playerRow,
	teamRow,
	trajectoryOf,
} from "./projection-rows";
import { readRanking } from "./ranking";

// What the store reads from the projection tables, validated row by row.

type HeadToHeadRow = Projections["headToHead"][number];
type PlayerRow = Projections["players"][number];

const headToHeadOf = (row: unknown): HeadToHeadRow => {
	const pair = pairRow.parse(row);
	return {
		year: pair.year,
		teams: [pair.team_a, pair.team_b],
		series: [pair.series_a, pair.series_b],
		games: [pair.games_a, pair.games_b],
	};
};

const readTrajectory = (db: DatabaseSync) =>
	db
		.prepare("SELECT row FROM projections_trajectory ORDER BY seq")
		.all()
		.map((row) => trajectoryOf(String(row.row)));

/** Who took and lost each AI club, in the order of the facts (#1762). */
export const readManagers = (db: DatabaseSync) =>
	db
		.prepare("SELECT row FROM projections_managers ORDER BY seq")
		.all()
		.map((row) => managerOf(String(row.row)));

/** The rows the trajectory of the AI manager `manager`, now at `team`, is told from. */
export function readManagerRows(
	db: DatabaseSync,
	manager: string,
	team: string | null,
) {
	const managers = readManagers(db);
	const clubs = managers.flatMap((row) =>
		row.kind !== "season" && row.manager === manager ? [row.team] : [],
	);
	const teams = new Set([...clubs, ...(team === null ? [] : [team])]);
	return {
		managers,
		placings: readPlacings(db, [...teams]),
		honours: readHonours(db),
	};
}

const PLAYER_ORDER = "year, competition, player, role, champion";

/** Keep the first appearance of each pair in projection order (#2159). */
export function readPlayerRecords(
	db: DatabaseSync,
	players: readonly string[],
) {
	if (players.length === 0) return [];
	const marks = players.map(() => "?").join(", ");
	const rows = db
		.prepare(
			`SELECT player, champion, SUM(wins) AS won, SUM(games) - SUM(wins) AS lost
			FROM (
				SELECT player, champion, games, wins,
					ROW_NUMBER() OVER (ORDER BY ${PLAYER_ORDER}) AS ordinal
				FROM projections_players WHERE player IN (${marks})
			)
			GROUP BY player, champion ORDER BY MIN(ordinal)`,
		)
		.all(...players);
	return careerViews.playerRecords.parse(rows);
}

/** The rows of `players`, in the order of their keys (#1166). */
export function readPlayerStats(
	db: DatabaseSync,
	players: readonly string[],
): PlayerRow[] {
	if (players.length === 0) return [];
	const marks = players.map(() => "?").join(", ");
	return db
		.prepare(
			`SELECT * FROM projections_players WHERE player IN (${marks})
			ORDER BY ${PLAYER_ORDER}`,
		)
		.all(...players)
		.map((row) => playerRow.parse(row));
}

/** The head-to-head of `year` between two teams, whichever way it is stored (#1166). */
export function readHeadToHead(
	db: DatabaseSync,
	year: number,
	a: string,
	b: string,
): HeadToHeadRow | undefined {
	const row = db
		.prepare(
			`SELECT * FROM projections_head_to_head WHERE year = ?
			AND ((team_a = ? AND team_b = ?) OR (team_a = ? AND team_b = ?))`,
		)
		.get(year, a, b, b, a);
	return row && headToHeadOf(row);
}

/** The rows a career's trajectory is told from (#1166). */
export const readTrajectoryRows = (db: DatabaseSync) => ({
	trajectory: readTrajectory(db),
	honours: readHonours(db),
});

/** Every row of the projections, in the order of their keys. */
export function readProjections(db: DatabaseSync): Projections {
	return {
		...readTrajectoryRows(db),
		managers: readManagers(db),
		...readHistory(db),
		...readRanking(db),
		weeks: readWeeks(db),
		mail: readMail(db),
		players: db
			.prepare(`SELECT * FROM projections_players ORDER BY ${PLAYER_ORDER}`)
			.all()
			.map((row) => playerRow.parse(row)),
		teams: db
			.prepare(
				"SELECT * FROM projections_teams ORDER BY year, competition, team",
			)
			.all()
			.map((row) => teamRow.parse(row)),
		headToHead: db
			.prepare(
				"SELECT * FROM projections_head_to_head ORDER BY year, team_a, team_b",
			)
			.all()
			.map(headToHeadOf),
	};
}
