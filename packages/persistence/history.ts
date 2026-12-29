import type { DatabaseSync } from "node:sqlite";
import { ROLES, seriesSummary, staffPost } from "@rift-legends/contracts";
import type { Projections } from "@rift-legends/core";
import { z } from "zod";

export const HISTORY_TABLES = `
CREATE TABLE projections_honours (
 year INTEGER NOT NULL,
 competition TEXT NOT NULL,
 team TEXT NOT NULL,
 position INTEGER NOT NULL,
 mvp TEXT,
 PRIMARY KEY (year,competition)
) STRICT;

CREATE TABLE projections_titles (
 year INTEGER NOT NULL,
 competition TEXT NOT NULL,
 split TEXT NOT NULL,
 stage TEXT NOT NULL,
 team TEXT NOT NULL,
 position INTEGER NOT NULL,
 day INTEGER NOT NULL,
 runner_up TEXT,
 score TEXT,
 mvp TEXT,
 PRIMARY KEY (year,competition,split)
) STRICT;
CREATE INDEX projections_titles_by_team ON projections_titles(team);
CREATE INDEX projections_titles_by_runner_up ON projections_titles(runner_up);

CREATE TABLE projections_placings (
 year INTEGER NOT NULL,
 competition TEXT NOT NULL,
 stage TEXT NOT NULL,
 team TEXT NOT NULL,
 rank INTEGER NOT NULL,
 position INTEGER NOT NULL,
 PRIMARY KEY (year,competition,stage,team)
) STRICT, WITHOUT ROWID;
CREATE INDEX projections_placings_by_team ON projections_placings(team);

CREATE TABLE projections_rosters (
 year INTEGER NOT NULL,
 competition TEXT NOT NULL,
 team TEXT NOT NULL,
 player TEXT NOT NULL,
 role TEXT NOT NULL,
 split TEXT NOT NULL,
 games INTEGER NOT NULL,
 wins INTEGER NOT NULL,
 best INTEGER NOT NULL,
 rating INTEGER NOT NULL,
 kills INTEGER NOT NULL,
 deaths INTEGER NOT NULL,
 assists INTEGER NOT NULL,
 PRIMARY KEY (year,competition,team,player,role,split)
) STRICT, WITHOUT ROWID;
CREATE INDEX projections_rosters_by_team ON projections_rosters(team);
CREATE INDEX projections_rosters_by_player ON projections_rosters(player);

CREATE TABLE projections_moves (
 position INTEGER NOT NULL,
 year INTEGER NOT NULL,
 day INTEGER NOT NULL,
 person TEXT,
 kind TEXT NOT NULL,
 "from" TEXT,
 "to" TEXT,
 post TEXT,
 coach TEXT,
 UNIQUE(position,person)
) STRICT;
CREATE INDEX projections_moves_from ON projections_moves("from");
CREATE INDEX projections_moves_to ON projections_moves("to");
CREATE INDEX projections_moves_person ON projections_moves(person);
`;

const entry = { year: z.int(), competition: z.string(), team: z.string() };
const honourRow = z.object({
	...entry,
	position: z.int(),
	mvp: z.string().nullable(),
});
export const placingRow = z.object({
	...entry,
	stage: z.string(),
	rank: z.int(),
	position: z.int(),
});
const rosterRow = z.object({
	...entry,
	player: z.string(),
	role: z.string(),
	games: z.int(),
	wins: z.int(),
	best: z.int(),
});
export const splitRosterRow = rosterRow.extend({
	split: z.string(),
	rating: z.int(),
	kills: z.int(),
	deaths: z.int(),
	assists: z.int(),
});
const titleRow = z.object({
	...entry,
	split: z.string(),
	stage: z.string(),
	position: z.int(),
	day: z.int(),
	runner_up: z.string().nullable(),
	score: z.string().nullable(),
	mvp: z.string().nullable(),
});
const scoreJson = z.tuple([z.int(), z.int()]);
const moveRow = z.object({
	position: z.int(),
	year: z.int(),
	day: z.int(),
	person: z.string().nullable(),
	kind: z.enum(["player", "staff"]),
	from: z.string().nullable(),
	to: z.string().nullable(),
	post: z.string().nullable(),
	coach: z.string().nullable(),
});

/** Adds each of `rows` with `sql`, which is only prepared if there is any. */
function insertRows<R>(
	db: DatabaseSync,
	sql: string,
	rows: readonly R[],
	values: (row: R) => (string | number | null)[],
) {
	if (!rows.length) return;
	const insert = db.prepare(sql);
	for (const row of rows) insert.run(...values(row));
}

const jsonOf = (value: unknown) =>
	value === null ? null : JSON.stringify(value);

export function addHistory(
	db: DatabaseSync,
	{ honours, titles, placings, moves, rosters }: Projections,
) {
	insertRows(
		db,
		"INSERT INTO projections_honours VALUES (?,?,?,?,?)",
		honours,
		(r) => [r.year, r.competition, r.team, r.position, jsonOf(r.mvp)],
	);
	insertRows(
		db,
		"INSERT INTO projections_titles VALUES (?,?,?,?,?,?,?,?,?,?)",
		titles,
		(r) => [
			...[r.year, r.competition, r.split, r.stage, r.team, r.position, r.day],
			...[r.runnerUp, jsonOf(r.score), jsonOf(r.mvp)],
		],
	);
	insertRows(
		db,
		"INSERT INTO projections_placings VALUES (?,?,?,?,?,?)",
		placings,
		(r) => [r.year, r.competition, r.stage, r.team, r.rank, r.position],
	);
	insertRows(
		db,
		`INSERT INTO projections_rosters VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
 ON CONFLICT(year,competition,team,player,role,split) DO UPDATE SET
 games=games+excluded.games,wins=wins+excluded.wins,best=best+excluded.best,
 rating=rating+excluded.rating,kills=kills+excluded.kills,
 deaths=deaths+excluded.deaths,assists=assists+excluded.assists`,
		rosters,
		(r) => [
			...[r.year, r.competition, r.team, r.player, r.role, r.split],
			...[r.games, r.wins, r.best, r.rating, r.kills, r.deaths, r.assists],
		],
	);
	insertRows(
		db,
		"INSERT INTO projections_moves VALUES (?,?,?,?,?,?,?,?,?)",
		moves,
		(r) => [
			...[r.position, r.year, r.day, r.person, r.kind, r.from, r.to],
			jsonOf(r.post),
			// Nobody is `null` in it; a move that says nothing of the coach, NULL.
			JSON.stringify(r.coach) ?? null,
		],
	);
}

const mvpOf = (mvp: string | null) =>
	mvp === null ? null : seriesSummary.shape.mvp.parse(JSON.parse(mvp));

export function honourOf(row: unknown) {
	const { mvp, ...fields } = honourRow.parse(row);
	return { ...fields, mvp: mvpOf(mvp) };
}

function titleOf(row: unknown) {
	const { mvp, score, runner_up, ...fields } = titleRow.parse(row);
	return {
		...fields,
		runnerUp: runner_up,
		score: score === null ? null : scoreJson.parse(JSON.parse(score)),
		mvp: mvpOf(mvp),
	};
}

/** The titles of the career, or those that `where` asks for, as they came. */
export const readTitles = (
	db: DatabaseSync,
	where = "",
	...values: (string | number | null)[]
) =>
	db
		.prepare(`SELECT * FROM projections_titles ${where} ORDER BY position`)
		.all(...values)
		.map(titleOf);

export const readHonours = (db: DatabaseSync) =>
	db
		.prepare("SELECT * FROM projections_honours ORDER BY year,competition")
		.all()
		.map(honourOf);

/** The places of `teams` in every stage they finished (#1762). */
export const readPlacings = (db: DatabaseSync, teams: readonly string[]) =>
	db
		.prepare(
			`SELECT * FROM projections_placings
			WHERE team IN (${teams.map(() => "?").join(", ")})
			ORDER BY position, team`,
		)
		.all(...teams)
		.map((r) => placingRow.parse(r));

export function readHistory(db: DatabaseSync) {
	return {
		titles: readTitles(db),
		placings: db
			.prepare(
				"SELECT * FROM projections_placings ORDER BY year,competition,stage,team",
			)
			.all()
			.map((r) => placingRow.parse(r)),
		rosters: db
			.prepare(
				"SELECT * FROM projections_rosters ORDER BY year,competition,team,player,role,split",
			)
			.all()
			.map((r) => splitRosterRow.parse(r)),
		moves: readMoves(db),
	};
}

const recordPlayerRow = z.object({
	year: z.int(),
	competition: z.string(),
	player: z.string(),
	role: z.enum(ROLES),
	games: z.int(),
	rating: z.int(),
	kills: z.int(),
	deaths: z.int(),
	assists: z.int(),
});
const recordTeamRow = z.object({ ...entry, games: z.int() });

/** Which records to read: of a player, a season or, for him, before a fact. */
type RecordsOf = (
	| { readonly player: string; readonly end?: number; readonly year?: never }
	| { readonly year: number; readonly player?: never; readonly end?: never }
	| { readonly [none in "player" | "end" | "year"]?: never }
) & { readonly fromYear?: number | undefined };

/**
 * Every row of the competitions `player` played, which decide their titles and
 * awards (plan 27, H4), those of a season, or all of them: one read of each
 * table for everyone (plan 30, D4). The champions of a player and role come
 * added up, and so do the splits. The join, in that order, finds each
 * competition by its key: it does not read those he did not play. With `end`,
 * only those that ended before the fact at that position: nothing changes them
 * any more (#2085).
 */
export function readRecordRows(
	db: DatabaseSync,
	{ player, year, end, fromYear }: RecordsOf = {},
) {
	const played =
		player === undefined
			? ""
			: `(SELECT DISTINCT year, competition FROM projections_rosters WHERE player = ?
				${end === undefined ? "" : "INTERSECT SELECT year, competition FROM projections_honours WHERE position < ?"})
				CROSS JOIN `;
	const conditions = [];
	if (year !== undefined) conditions.push("year = ?");
	if (fromYear !== undefined) conditions.push("year >= ?");
	const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
	const values = [player, end, year, fromYear].filter(
		(given) => given !== undefined,
	);
	const select = (columns: string, table: string, order: string) =>
		db
			.prepare(
				`SELECT ${columns} FROM ${played}projections_${table}
				${player === undefined ? "" : "USING (year, competition)"}
				${where} ${order}`,
			)
			.all(...values);
	return {
		honours: select("*", "honours", "ORDER BY year, competition").map(honourOf),
		placings: select(
			"*",
			"placings",
			"ORDER BY year, competition, stage, team",
		).map((row) => placingRow.parse(row)),
		rosters: select(
			`year, competition, team, player, role, SUM(games) AS games,
			SUM(wins) AS wins, SUM(best) AS best`,
			"rosters",
			`GROUP BY year, competition, team, player, role
			ORDER BY year, competition, team, player, role`,
		).map((row) => rosterRow.parse(row)),
		players: select(
			`year, competition, player, role, SUM(games) AS games,
			SUM(rating) AS rating, SUM(kills) AS kills, SUM(deaths) AS deaths,
			SUM(assists) AS assists`,
			"players",
			`GROUP BY year, competition, player, role
			ORDER BY year, competition, player, role`,
		).map((row) => recordPlayerRow.parse(row)),
		teams: select(
			"year, competition, team, games",
			"teams",
			"ORDER BY year, competition, team",
		).map((row) => recordTeamRow.parse(row)),
	};
}

/** What is left of `rows` from a season on, as reading them from it gives. */
export function recordRowsSince(
	rows: ReturnType<typeof readRecordRows>,
	fromYear: number,
): ReturnType<typeof readRecordRows> {
	const since = <R extends { readonly year: number }>(all: readonly R[]) =>
		all.filter(({ year }) => year >= fromYear);
	return {
		honours: since(rows.honours),
		placings: since(rows.placings),
		rosters: since(rows.rosters),
		players: since(rows.players),
		teams: since(rows.teams),
	};
}

export function moveOf(row: unknown) {
	const { post, coach, ...fields } = moveRow.parse(row);
	return {
		...fields,
		post: post === null ? null : staffPost.parse(JSON.parse(post)),
		coach:
			coach === null
				? undefined
				: z.string().nullable().parse(JSON.parse(coach)),
	};
}

export const readMoves = (db: DatabaseSync) =>
	db
		.prepare("SELECT * FROM projections_moves ORDER BY position,rowid")
		.all()
		.map(moveOf);
