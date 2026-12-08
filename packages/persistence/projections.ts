import type { DatabaseSync } from "node:sqlite";
import {
	type Fact,
	PROJECTED_FACTS,
	type ProjectionContext,
	type Projections,
	projectFacts,
	type TrajectoryRow,
} from "@rift-legends/core";
import { z } from "zod";
import { factOf, position } from "./rows";

// The career's projections (plan 13, R1 and R2, #731): honours, player stats
// and head-to-head, in tables of their own that only the facts fill. Each
// save adds the rows of its facts; opening a file whose tables are missing or
// come from another version of the fold drops them and folds every fact
// again. They are a cache of the facts, so they never need a migration.

/** Version of the fold and its tables; raising it rebuilds them on open. */
const PROJECTIONS_VERSION = 3;

const TABLES = `
CREATE TABLE projections_meta (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	version INTEGER NOT NULL,
	position INTEGER NOT NULL,
	context TEXT
) STRICT;

CREATE TABLE projections_honours (
	year INTEGER NOT NULL,
	competition TEXT NOT NULL,
	team TEXT NOT NULL,
	PRIMARY KEY (year, competition)
) STRICT;

CREATE TABLE projections_players (
	year INTEGER NOT NULL,
	player TEXT NOT NULL,
	champion TEXT NOT NULL,
	games INTEGER NOT NULL,
	wins INTEGER NOT NULL,
	kills INTEGER NOT NULL,
	deaths INTEGER NOT NULL,
	assists INTEGER NOT NULL,
	gold INTEGER NOT NULL,
	damage INTEGER NOT NULL,
	participation INTEGER NOT NULL,
	vision INTEGER NOT NULL,
	rating INTEGER NOT NULL,
	seconds INTEGER NOT NULL,
	PRIMARY KEY (year, player, champion)
) STRICT;

CREATE INDEX projections_players_by_player ON projections_players (player);

CREATE TABLE projections_head_to_head (
	year INTEGER NOT NULL,
	team_a TEXT NOT NULL,
	team_b TEXT NOT NULL,
	series_a INTEGER NOT NULL,
	series_b INTEGER NOT NULL,
	games_a INTEGER NOT NULL,
	games_b INTEGER NOT NULL,
	PRIMARY KEY (year, team_a, team_b)
) STRICT;

CREATE TABLE projections_trajectory (
	seq INTEGER PRIMARY KEY,
	row TEXT NOT NULL
) STRICT;
`;

const STATS = [
	"games",
	"wins",
	"kills",
	"deaths",
	"assists",
	"gold",
	"damage",
	"participation",
	"vision",
	"rating",
	"seconds",
] as const;

const metaRow = z.object({ position: z.int(), context: z.string().nullable() });
const contextOf = (json: string): ProjectionContext =>
	z
		.strictObject({
			team: z.string().nullable(),
			day: z.int(),
			year: z.int().nullable(),
			finals: z.record(z.string(), z.string()),
		})
		.parse(JSON.parse(json));
const honourRow = z.object({
	year: z.int(),
	competition: z.string(),
	team: z.string(),
});
const playerRow = z.object({
	year: z.int(),
	player: z.string(),
	champion: z.string(),
	games: z.int(),
	wins: z.int(),
	kills: z.int(),
	deaths: z.int(),
	assists: z.int(),
	gold: z.int(),
	damage: z.int(),
	participation: z.int(),
	vision: z.int(),
	rating: z.int(),
	seconds: z.int(),
});
const pairRow = z.object({
	year: z.int(),
	team_a: z.string(),
	team_b: z.string(),
	series_a: z.int(),
	series_b: z.int(),
	games_a: z.int(),
	games_b: z.int(),
});

const trajectoryRow = z.discriminatedUnion("kind", [
	z.strictObject({
		kind: z.literal("arrived"),
		year: z.int(),
		team: z.string(),
		day: z.int(),
	}),
	z.strictObject({
		kind: z.literal("result"),
		year: z.int(),
		team: z.string(),
		competition: z.string(),
		stage: z.string(),
		rank: z.int(),
	}),
	z.strictObject({
		kind: z.literal("objective"),
		year: z.int(),
		team: z.string(),
		met: z.boolean(),
	}),
	z.strictObject({
		kind: z.literal("sacked"),
		year: z.int(),
		team: z.string(),
		day: z.int(),
		reason: z.string(),
	}),
]);
const trajectoryOf = (json: string): TrajectoryRow =>
	trajectoryRow.parse(JSON.parse(json));

/** Creates the empty tables of a career with no facts projected yet. */
export function createProjections(db: DatabaseSync) {
	db.exec(TABLES);
	db.prepare("INSERT INTO projections_meta VALUES (1, ?, 0, NULL)").run(
		PROJECTIONS_VERSION,
	);
}

/**
 * Adds the rows of `facts`, the facts of one command from `position` on, and
 * keeps the context for the next one. Runs inside the command's transaction.
 */
export function project(
	db: DatabaseSync,
	position: number,
	facts: readonly Fact[],
	next: number,
) {
	const meta = metaRow.parse(
		db.prepare("SELECT position, context FROM projections_meta").get(),
	);
	if (meta.position !== position) {
		throw new Error(
			`The projections are at position ${meta.position}, not ${position}`,
		);
	}
	const before = meta.context === null ? null : contextOf(meta.context);
	const { context, rows } = projectFacts(before, facts);
	add(db, rows);
	db.prepare("UPDATE projections_meta SET position = ?, context = ?").run(
		next,
		context && JSON.stringify(context),
	);
}

function add(
	db: DatabaseSync,
	{ honours, players, headToHead, trajectory }: Projections,
) {
	const honour = db.prepare(
		"INSERT INTO projections_honours (year, competition, team) VALUES (?, ?, ?)",
	);
	for (const { year, competition, team } of honours)
		honour.run(year, competition, team);
	const player = db.prepare(
		`INSERT INTO projections_players (year, player, champion, ${STATS.join(", ")})
		VALUES (?, ?, ?, ${STATS.map(() => "?").join(", ")})
		ON CONFLICT (year, player, champion) DO UPDATE SET
		${STATS.map((stat) => `${stat} = ${stat} + excluded.${stat}`).join(", ")}`,
	);
	for (const row of players)
		player.run(
			row.year,
			row.player,
			row.champion,
			...STATS.map((stat) => row[stat]),
		);
	const pair = db.prepare(
		`INSERT INTO projections_head_to_head
		(year, team_a, team_b, series_a, series_b, games_a, games_b)
		VALUES (?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT (year, team_a, team_b) DO UPDATE SET
		series_a = series_a + excluded.series_a,
		series_b = series_b + excluded.series_b,
		games_a = games_a + excluded.games_a,
		games_b = games_b + excluded.games_b`,
	);
	for (const { year, teams, series, games } of headToHead)
		pair.run(year, ...teams, ...series, ...games);
	const step = db.prepare(
		"INSERT INTO projections_trajectory (row) VALUES (?)",
	);
	for (const row of trajectory) step.run(JSON.stringify(row));
}

/** Whether `table` is one of the projections' tables, of any version. */
export const isProjection = (table: string) => table.startsWith("projections_");

/** Drops every projection table, of any version, so the next open rebuilds them. */
export function dropProjections(db: DatabaseSync) {
	const tables = db
		.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'")
		.all()
		.map(({ name }) => String(name))
		.filter(isProjection);
	for (const name of tables)
		db.exec(`DROP TABLE "${name.replaceAll('"', '""')}"`);
}

/**
 * Makes the tables of an opened career current: without them, or with
 * another version, they are dropped and every fact is folded again. Then it
 * projects any fact they have not seen yet.
 */
export function syncProjections(db: DatabaseSync) {
	const meta = db
		.prepare(
			"SELECT name FROM sqlite_schema WHERE type = 'table' AND name = 'projections_meta'",
		)
		.get()
		? db.prepare("SELECT version, position FROM projections_meta").get()
		: undefined;
	const current = meta?.version === PROJECTIONS_VERSION;
	const { position: end } = position.parse(
		db.prepare("SELECT position FROM state").get(),
	);
	if (current && meta?.position === end) return;
	db.exec("BEGIN IMMEDIATE");
	try {
		if (!current) {
			dropProjections(db);
			createProjections(db);
		}
		const { position: from } = position.parse(
			db.prepare("SELECT position FROM projections_meta").get(),
		);
		const types = PROJECTED_FACTS.map(() => "?").join(", ");
		const facts = db
			.prepare(
				`SELECT fact FROM facts WHERE position >= ? AND type IN (${types}) ORDER BY position`,
			)
			.all(from, ...PROJECTED_FACTS)
			.map((row) => factOf(row.fact));
		project(db, from, facts, end);
		db.exec("COMMIT");
	} catch (error) {
		if (db.isTransaction) db.exec("ROLLBACK");
		throw error;
	}
}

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

const readHonours = (db: DatabaseSync) =>
	db
		.prepare(
			"SELECT year, competition, team FROM projections_honours ORDER BY year, competition",
		)
		.all()
		.map((row) => honourRow.parse(row));

const readTrajectory = (db: DatabaseSync) =>
	db
		.prepare("SELECT row FROM projections_trajectory ORDER BY seq")
		.all()
		.map((row) => trajectoryOf(String(row.row)));

/** The rows of `players`, in the order of their keys (#1166). */
export function readPlayerStats(
	db: DatabaseSync,
	players: readonly string[],
): PlayerRow[] {
	if (players.length === 0) return [];
	const marks = players.map(() => "?").join(", ");
	return db
		.prepare(
			`SELECT year, player, champion, ${STATS.join(", ")}
			FROM projections_players WHERE player IN (${marks})
			ORDER BY year, player, champion`,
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
		players: db
			.prepare(
				`SELECT year, player, champion, ${STATS.join(", ")}
				FROM projections_players ORDER BY year, player, champion`,
			)
			.all()
			.map((row) => playerRow.parse(row)),
		headToHead: db
			.prepare(
				"SELECT * FROM projections_head_to_head ORDER BY year, team_a, team_b",
			)
			.all()
			.map(headToHeadOf),
	};
}
