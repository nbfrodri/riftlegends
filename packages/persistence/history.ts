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
 games INTEGER NOT NULL,
 wins INTEGER NOT NULL,
 best INTEGER NOT NULL,
 PRIMARY KEY (year,competition,team,player,role)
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
`;

const entry = { year: z.int(), competition: z.string(), team: z.string() };
const honourRow = z.object({
	...entry,
	position: z.int(),
	mvp: z.string().nullable(),
});
const placingRow = z.object({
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

export function addHistory(
	db: DatabaseSync,
	{ honours, placings, moves, rosters }: Projections,
) {
	if (honours.length) {
		const insert = db.prepare(
			"INSERT INTO projections_honours VALUES (?,?,?,?,?)",
		);
		for (const r of honours)
			insert.run(
				r.year,
				r.competition,
				r.team,
				r.position,
				r.mvp && JSON.stringify(r.mvp),
			);
	}
	if (placings.length) {
		const insert = db.prepare(
			"INSERT INTO projections_placings VALUES (?,?,?,?,?,?)",
		);
		for (const r of placings)
			insert.run(r.year, r.competition, r.stage, r.team, r.rank, r.position);
	}
	if (rosters.length) {
		const insert =
			db.prepare(`INSERT INTO projections_rosters VALUES (?,?,?,?,?,?,?,?)
 ON CONFLICT(year,competition,team,player,role) DO UPDATE SET
 games=games+excluded.games,wins=wins+excluded.wins,best=best+excluded.best`);
		for (const r of rosters)
			insert.run(
				r.year,
				r.competition,
				r.team,
				r.player,
				r.role,
				r.games,
				r.wins,
				r.best,
			);
	}
	if (moves.length) {
		const insert = db.prepare(
			"INSERT INTO projections_moves VALUES (?,?,?,?,?,?,?,?,?)",
		);
		for (const r of moves)
			insert.run(
				r.position,
				r.year,
				r.day,
				r.person,
				r.kind,
				r.from,
				r.to,
				r.post && JSON.stringify(r.post),
				JSON.stringify(r.coach) ?? null,
			);
	}
}

function honourOf(row: unknown) {
	const { mvp, ...fields } = honourRow.parse(row);
	return {
		...fields,
		mvp: mvp === null ? null : seriesSummary.shape.mvp.parse(JSON.parse(mvp)),
	};
}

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
		placings: db
			.prepare(
				"SELECT * FROM projections_placings ORDER BY year,competition,stage,team",
			)
			.all()
			.map((r) => placingRow.parse(r)),
		rosters: db
			.prepare(
				"SELECT * FROM projections_rosters ORDER BY year,competition,team,player,role",
			)
			.all()
			.map((r) => rosterRow.parse(r)),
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
type RecordsOf =
	| { readonly player: string; readonly end?: number; readonly year?: never }
	| { readonly year: number; readonly player?: never; readonly end?: never }
	| { readonly [none in "player" | "end" | "year"]?: never };

/**
 * Every row of the competitions `player` played, which decide their titles and
 * awards (plan 27, H4), those of a season, or all of them: one read of each
 * table for everyone (plan 30, D4). The champions of a player and role come
 * added up. The join, in that order, finds each competition by its key: it
 * does not read those he did not play. With `end`, only those that ended before
 * the fact at that position: nothing changes them any more (#2085).
 */
export function readRecordRows(
	db: DatabaseSync,
	{ player, year, end }: RecordsOf = {},
) {
	const played =
		player === undefined
			? ""
			: `(SELECT DISTINCT year, competition FROM projections_rosters WHERE player = ?
				${end === undefined ? "" : "INTERSECT SELECT year, competition FROM projections_honours WHERE position < ?"})
				CROSS JOIN `;
	const values = [player, end, year].filter((given) => given !== undefined);
	const select = (columns: string, table: string, order: string) =>
		db
			.prepare(
				`SELECT ${columns} FROM ${played}projections_${table}
				${player === undefined ? "" : "USING (year, competition)"}
				${year === undefined ? "" : "WHERE year = ?"} ${order}`,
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
			"*",
			"rosters",
			"ORDER BY year, competition, team, player, role",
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

export const readMoves = (db: DatabaseSync) =>
	db
		.prepare("SELECT * FROM projections_moves ORDER BY position,rowid")
		.all()
		.map((row) => {
			const { post, coach, ...fields } = moveRow.parse(row);
			return {
				...fields,
				post: post === null ? null : staffPost.parse(JSON.parse(post)),
				coach:
					coach === null
						? undefined
						: z.string().nullable().parse(JSON.parse(coach)),
			};
		});
