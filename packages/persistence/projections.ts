import type { DatabaseSync } from "node:sqlite";
import { statSums, teamStatSums } from "@rift-legends/contracts";
import {
	type Fact,
	PROJECTED_FACTS,
	type Projections,
	projectFacts,
	savedDayReached,
} from "@rift-legends/core";
import { addHistory, HISTORY_TABLES, readMoves } from "./history";
import { MAIL_TABLE, saveMail } from "./mail";
import { addWeeks, WEEKS_TABLE } from "./news";
import { contextOf, metaRow } from "./projection-rows";
import { addRanking, RANKING_TABLES, savedRatings } from "./ranking";
import { CareerUnreadable, factAt, position, readSaved } from "./rows";
import { transaction } from "./transaction";

// The career's projections (plan 13, R1 and R2, #731): honours, player and
// team stat sums per competition (plan 42, E5) and head-to-head, in tables
// of their own that only the facts fill. Each save adds the rows of its
// facts; opening a file whose tables are missing or come from another
// version of the fold drops them and folds every fact again. They are a
// cache of the facts, so they never need a migration.

/** Version of the fold and its tables; raising it rebuilds them on open. */
const PROJECTIONS_VERSION = 10;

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

${HISTORY_TABLES}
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

CREATE TABLE projections_managers (
	seq INTEGER PRIMARY KEY,
	row TEXT NOT NULL
) STRICT;
${RANKING_TABLES}${WEEKS_TABLE}${MAIL_TABLE}`;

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
			? readSaved(() => savedRatings(db))
			: undefined;
	const { context, rows, mailGone } = projectFacts(
		before,
		facts,
		ratings,
		reached,
	);
	add(db, rows);
	addRanking(db, rows);
	addWeeks(db, rows.weeks);
	saveMail(db, rows.mail, mailGone);
	db.prepare(
		"UPDATE projections_meta SET position = ?, context = ?, reached = ?",
	).run(next, context && JSON.stringify(context), reached ?? null);
}

function add(db: DatabaseSync, rows: Projections) {
	addHistory(db, rows);
	const { players, teams, headToHead, trajectory, managers } = rows;
	for (const [table, steps] of [
		["projections_trajectory", trajectory],
		["projections_managers", managers],
	] as const) {
		if (!steps.length) continue;
		const step = db.prepare(`INSERT INTO ${table} (row) VALUES (?)`);
		for (const row of steps) step.run(JSON.stringify(row));
	}
	// Draft turns, movements and pending games contribute no series rows.
	if (!players.length && !teams.length && !headToHead.length) return;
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

/** The facts a rebuild has in memory at a time: a season projects some 3,500. */
const FOLD_BATCH = 1_000;

/**
 * Projects every fact the tables have not seen, up to `end`, reading `batch`
 * at a time: a long career is never whole in memory (#1837). The context goes
 * on from one batch to the next as it does between commands.
 */
function foldFacts(
	db: DatabaseSync,
	end: number,
	reached: number | undefined,
	batch: number,
) {
	const types = PROJECTED_FACTS.map(() => "?").join(", ");
	const read = db.prepare(
		`SELECT position, fact FROM facts WHERE position >= ? AND type IN (${types})
		ORDER BY position LIMIT ?`,
	);
	let { position: from } = position.parse(
		db.prepare("SELECT position FROM projections_meta").get(),
	);
	for (;;) {
		const facts = read.all(from, ...PROJECTED_FACTS, batch).map(factAt);
		const last = facts.at(-1);
		// Only after the last fact is the career at the day it has reached.
		if (!last || facts.length < batch)
			return project(db, from, facts, end, reached);
		project(db, from, facts, last.position + 1);
		from = last.position + 1;
	}
}

/**
 * Whether the rows the career goes on from can be read: the context and the
 * moves. They are a cache of the facts, so if not, those are folded again
 * (#2070).
 */
const isCacheReadable = (db: DatabaseSync, context: unknown) => {
	try {
		readSaved(() => {
			if (context !== null) contextOf(String(context));
			readMoves(db);
		});
		return true;
	} catch (error) {
		if (error instanceof CareerUnreadable) return false;
		throw error;
	}
};

/** What the tables of the file hold, and whether they need no work. */
function projectionsState(db: DatabaseSync) {
	const tables = new Set(projectionTables(db));
	const meta = tables.has("projections_meta")
		? db.prepare("SELECT * FROM projections_meta").get()
		: undefined;
	const current =
		meta?.version === PROJECTIONS_VERSION &&
		CURRENT_TABLES.every((table) => tables.has(table)) &&
		isCacheReadable(db, meta.context);
	const { position: end } = readSaved(() =>
		position.parse(db.prepare("SELECT position FROM state").get()),
	);
	return { meta, current, end, upToDate: current && meta?.position === end };
}

/** Whether opening the career reads no old fact to bring its tables up. */
export const areProjectionsUpToDate = (db: DatabaseSync) =>
	projectionsState(db).upToDate;

/**
 * Makes the tables of an opened career current: with one missing, or of
 * another version, or with rows it cannot read, they are dropped and every fact is folded again, up to
 * the day reached in the saved career. Then it projects any fact
 * they have not seen yet.
 */
export function syncProjections(db: DatabaseSync, batch = FOLD_BATCH) {
	const { meta, current, end, upToDate } = projectionsState(db);
	if (upToDate) return;
	transaction(db, () => {
		if (!current) {
			dropProjections(db);
			createProjections(db);
		}
		foldFacts(db, end, rebuildDay(db, meta?.reached), batch);
	});
}
