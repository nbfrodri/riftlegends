import type { DatabaseSync } from "node:sqlite";
import { statSums, teamStatSums } from "@rift-legends/contracts";
import {
	type Fact,
	PROJECTED_FACTS,
	type ProjectionContext,
	type Projections,
	projectFacts,
	savedDayReached,
	type TrajectoryRow,
} from "@rift-legends/core";
import { z } from "zod";
import {
	addRanking,
	RANKING_TABLES,
	rankingContext,
	readRanking,
	savedRatings,
} from "./ranking";
import { factOf, position } from "./rows";

// The career's projections (plan 13, R1 and R2, #731): honours, player and
// team stat sums per competition (plan 42, E5) and head-to-head, in tables
// of their own that only the facts fill. Each save adds the rows of its
// facts; opening a file whose tables are missing or come from another
// version of the fold drops them and folds every fact again. They are a
// cache of the facts, so they never need a migration.

/** Version of the fold and its tables; raising it rebuilds them on open. */
const PROJECTIONS_VERSION = 5;

/** The sums of a player row (plan 42, §3.3), plus those of #731. */
const STATS = [...Object.keys(statSums.shape), "participation", "rating"];
/** The sums of a team row (plan 42, §3.3). */
const TEAM_STATS = Object.keys(teamStatSums.shape);
const columns = (names: readonly string[]) =>
	names.map((name) => `${name} INTEGER NOT NULL`).join(",\n\t");

const TABLES = `
CREATE TABLE projections_meta (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	version INTEGER NOT NULL,
	position INTEGER NOT NULL,
	context TEXT,
	reached INTEGER
) STRICT;

CREATE TABLE projections_honours (
	year INTEGER NOT NULL,
	competition TEXT NOT NULL,
	team TEXT NOT NULL,
	PRIMARY KEY (year, competition)
) STRICT;

CREATE TABLE projections_players (
	year INTEGER NOT NULL,
	competition TEXT NOT NULL,
	player TEXT NOT NULL,
	role TEXT NOT NULL,
	champion TEXT NOT NULL,
	${columns(STATS)},
	PRIMARY KEY (year, competition, player, role, champion)
) STRICT, WITHOUT ROWID;

CREATE INDEX projections_players_by_player ON projections_players (player);

CREATE TABLE projections_teams (
	year INTEGER NOT NULL,
	competition TEXT NOT NULL,
	team TEXT NOT NULL,
	${columns(TEAM_STATS)},
	PRIMARY KEY (year, competition, team)
) STRICT, WITHOUT ROWID;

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
${RANKING_TABLES}
`;

const metaRow = z.object({ position: z.int(), context: z.string().nullable() });
const playerSums = {
	player: z.string(),
	role: z.string(),
	champion: z.string(),
	participation: z.int(),
	rating: z.int(),
	...statSums.shape,
};
const teamSums = { team: z.string(), ...teamStatSums.shape };
const contextOf = (json: string): ProjectionContext =>
	z
		.strictObject({
			team: z.string().nullable(),
			day: z.int(),
			year: z.int().nullable(),
			finals: z.record(z.string(), z.string()),
			ranking: rankingContext.optional(),
			pending: z
				.strictObject({
					players: z.array(z.strictObject(playerSums)),
					teams: z.array(z.strictObject(teamSums)),
				})
				.optional(),
		})
		.parse(JSON.parse(json));
const honourRow = z.object({
	year: z.int(),
	competition: z.string(),
	team: z.string(),
});
const keys = { year: z.int(), competition: z.string() };
const playerRow = z.object({ ...keys, ...playerSums });
const teamRow = z.object({ ...keys, ...teamSums });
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
	db.prepare("INSERT INTO projections_meta VALUES (1, ?, 0, NULL, NULL)").run(
		PROJECTIONS_VERSION,
	);
}

/**
 * Adds the rows of `facts`, the facts of one command from `position` on, and
 * keeps the context for the next one, and the season day `reached` after
 * them for a rebuild. Runs inside the command's transaction.
 */
export function project(
	db: DatabaseSync,
	position: number,
	facts: readonly Fact[],
	next: number,
	reached?: number,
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
	const ratings =
		!before?.ranking && facts.some((f) => f.type === "season.created")
			? savedRatings(db)
			: undefined;
	const { context, rows } = projectFacts(before, facts, ratings, reached);
	add(db, rows);
	addRanking(db, rows);
	db.prepare(
		"UPDATE projections_meta SET position = ?, context = ?, reached = ?",
	).run(next, context && JSON.stringify(context), reached ?? null);
}

function add(
	db: DatabaseSync,
	{ honours, players, teams, headToHead, trajectory }: Projections,
) {
	const honour = db.prepare(
		"INSERT INTO projections_honours (year, competition, team) VALUES (?, ?, ?)",
	);
	for (const { year, competition, team } of honours)
		honour.run(year, competition, team);
	const player = upsert(
		db,
		"projections_players",
		["year", "competition", "player", "role", "champion"],
		STATS,
	);
	for (const row of players)
		player.run(
			row.year,
			row.competition,
			row.player,
			row.role,
			row.champion,
			...STATS.map((stat) => sumOf(row, stat)),
		);
	const team = upsert(
		db,
		"projections_teams",
		["year", "competition", "team"],
		TEAM_STATS,
	);
	for (const row of teams)
		team.run(
			row.year,
			row.competition,
			row.team,
			...TEAM_STATS.map((stat) => sumOf(row, stat)),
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

/** Adds rows to `table`: a row whose key is there sums its `sums` to it. */
const upsert = (
	db: DatabaseSync,
	table: string,
	key: readonly string[],
	sums: readonly string[],
) =>
	db.prepare(
		`INSERT INTO ${table} (${[...key, ...sums].join(", ")})
		VALUES (${[...key, ...sums].map(() => "?").join(", ")})
		ON CONFLICT (${key.join(", ")}) DO UPDATE SET
		${sums.map((sum) => `${sum} = ${sum} + excluded.${sum}`).join(", ")}`,
	);

/** The sum `name` of a row; the fold gives every one. */
function sumOf(row: Readonly<Record<string, unknown>>, name: string): number {
	const value = row[name];
	if (typeof value !== "number") throw new Error(`No sum ${name} in the row`);
	return value;
}

/** Whether `table` is one of the projections' tables, of any version. */
export const isProjection = (table: string) => table.startsWith("projections_");

/** The tables of this version, as `TABLES` creates them. */
const CURRENT_TABLES = [...TABLES.matchAll(/CREATE TABLE (\w+)/g)].map(
	(match) => String(match[1]),
);

/** The projection tables the file has, of any version. */
const projectionTables = (db: DatabaseSync) =>
	db
		.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'")
		.all()
		.map(({ name }) => String(name))
		.filter(isProjection);

/** Drops every projection table, of any version, so the next open rebuilds them. */
export function dropProjections(db: DatabaseSync) {
	for (const name of projectionTables(db))
		db.exec(`DROP TABLE "${name.replaceAll('"', '""')}"`);
}

/** Exports omit projections_meta, and v4 had no reached column. */
function rebuildDay(db: DatabaseSync, reached: unknown) {
	if (typeof reached === "number") return reached;
	const json = db.prepare("SELECT state FROM state").get()?.state;
	return typeof json === "string" ? savedDayReached(json) : undefined;
}

/**
 * Makes the tables of an opened career current: with one missing, or of
 * another version, they are dropped and every fact is folded again, up to
 * the day reached in the saved career. Then it projects any fact
 * they have not seen yet.
 */
export function syncProjections(db: DatabaseSync) {
	const tables = new Set(projectionTables(db));
	const meta = tables.has("projections_meta")
		? db.prepare("SELECT * FROM projections_meta").get()
		: undefined;
	const current =
		meta?.version === PROJECTIONS_VERSION &&
		CURRENT_TABLES.every((table) => tables.has(table));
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
		project(db, from, facts, end, rebuildDay(db, meta?.reached));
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

const PLAYER_ORDER = "year, competition, player, role, champion";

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
		...readRanking(db),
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
