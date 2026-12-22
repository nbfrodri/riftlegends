import type { DatabaseSync } from "node:sqlite";
import { seriesSummary, staffPost } from "@rift-legends/contracts";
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

export const readHonours = (db: DatabaseSync) =>
	db
		.prepare("SELECT * FROM projections_honours ORDER BY year,competition")
		.all()
		.map((row) => {
			const { mvp, ...fields } = honourRow.parse(row);
			return {
				...fields,
				mvp:
					mvp === null ? null : seriesSummary.shape.mvp.parse(JSON.parse(mvp)),
			};
		});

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
