import type { DatabaseSync } from "node:sqlite";
import {
	type Fact,
	PROJECTED_FACTS,
	type ProjectionContext,
	type Projections,
	projectFacts,
} from "@rift-legends/core";

// The career's projections (plan 13, R1 and R2, #731): honours, player stats
// and head-to-head, in tables of their own that only the facts fill. Each
// save adds the rows of its facts; opening a file whose tables are missing or
// come from another version of the fold drops them and folds every fact
// again. They are a cache of the facts, so they never need a migration.

/** Version of the fold and its tables; raising it rebuilds them on open. */
const PROJECTIONS_VERSION = 1;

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

type Row = Record<string, unknown>;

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
	const meta = db
		.prepare("SELECT position, context FROM projections_meta")
		.get() as Row;
	if (meta.position !== position) {
		throw new Error(
			`The projections are at position ${meta.position}, not ${position}`,
		);
	}
	const before =
		typeof meta.context === "string"
			? (JSON.parse(meta.context) as ProjectionContext)
			: null;
	const { context, rows } = projectFacts(before, facts);
	add(db, rows);
	db.prepare("UPDATE projections_meta SET position = ?, context = ?").run(
		next,
		context && JSON.stringify(context),
	);
}

function add(db: DatabaseSync, { honours, players, headToHead }: Projections) {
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
		? (db
				.prepare("SELECT version, position FROM projections_meta")
				.get() as Row)
		: undefined;
	const current = meta?.version === PROJECTIONS_VERSION;
	const { position: end } = db
		.prepare("SELECT position FROM state")
		.get() as Row;
	if (current && meta?.position === end) return;
	db.exec("BEGIN IMMEDIATE");
	try {
		if (!current) {
			dropProjections(db);
			createProjections(db);
		}
		const { position: from } = db
			.prepare("SELECT position FROM projections_meta")
			.get() as Row;
		const types = PROJECTED_FACTS.map(() => "?").join(", ");
		const facts = db
			.prepare(
				`SELECT fact FROM facts WHERE position >= ? AND type IN (${types}) ORDER BY position`,
			)
			.all(from as number, ...PROJECTED_FACTS)
			.map((row) => JSON.parse(row.fact as string) as Fact);
		project(db, from as number, facts, end as number);
		db.exec("COMMIT");
	} catch (error) {
		if (db.isTransaction) db.exec("ROLLBACK");
		throw error;
	}
}

/** Every row of the projections, in the order of their keys. */
export function readProjections(db: DatabaseSync): Projections {
	const all = (sql: string) => db.prepare(sql).all() as Row[];
	return {
		honours: all(
			"SELECT year, competition, team FROM projections_honours ORDER BY year, competition",
		).map((row) => ({
			year: row.year as number,
			competition: row.competition as string,
			team: row.team as string,
		})),
		players: all(
			`SELECT year, player, champion, ${STATS.join(", ")}
			FROM projections_players ORDER BY year, player, champion`,
		).map((row) => ({
			year: row.year as number,
			player: row.player as string,
			champion: row.champion as string,
			...(Object.fromEntries(STATS.map((stat) => [stat, row[stat]])) as Record<
				(typeof STATS)[number],
				number
			>),
		})),
		headToHead: all(
			"SELECT * FROM projections_head_to_head ORDER BY year, team_a, team_b",
		).map((row) => ({
			year: row.year as number,
			teams: [row.team_a as string, row.team_b as string],
			series: [row.series_a as number, row.series_b as number],
			games: [row.games_a as number, row.games_b as number],
		})),
	};
}
