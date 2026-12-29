import type { DatabaseSync } from "node:sqlite";
import type { Projections } from "@rift-legends/core";
import { z } from "zod";

export const RANKING_TABLES = `
CREATE TABLE projections_ranking_series (
	year INTEGER NOT NULL,
	position INTEGER NOT NULL,
	team TEXT NOT NULL,
	week INTEGER NOT NULL,
	opponent TEXT NOT NULL,
	competition TEXT NOT NULL,
	stage TEXT NOT NULL,
	wins INTEGER NOT NULL,
	losses INTEGER NOT NULL,
	before INTEGER NOT NULL,
	expected INTEGER NOT NULL,
	k INTEGER NOT NULL,
	m INTEGER NOT NULL,
	change INTEGER NOT NULL,
	PRIMARY KEY (year, position, team)
) STRICT, WITHOUT ROWID;
CREATE INDEX ranking_series_by_team ON projections_ranking_series (team, year, week);

CREATE TABLE projections_ranking_weeks (
	year INTEGER NOT NULL,
	week INTEGER NOT NULL,
	team TEXT NOT NULL,
	points INTEGER NOT NULL,
	place INTEGER NOT NULL,
	PRIMARY KEY (year, week, team)
) STRICT, WITHOUT ROWID;
CREATE INDEX ranking_weeks_by_team ON projections_ranking_weeks (team);
`;

const entry = z.tuple([z.string(), z.int()]);
export const rankingContext = z.strictObject({
	year: z.int(),
	teams: z.array(
		z.object({
			id: z.string(),
			competition: z.string(),
			region: z.string(),
			rank: z.int(),
		}),
	),
	stages: z.array(
		z.tuple([
			z.string(),
			z.enum(["roundRobin", "groups", "swiss", "singleElim", "doubleElim"]),
		]),
	),
	points: z.array(entry),
	previous: z.array(entry),
	week: z.int().nullable(),
});

const ratingRow = z.object({ id: z.string(), rating: z.int() });

/** Read only team ratings from the career's copy. Old copies have none. */
export function savedRatings(db: DatabaseSync) {
	return db
		.prepare(`SELECT json_extract(t.value,'$.id') AS id,
		json_extract(t.value,'$.rating') AS rating
		FROM content c, json_each(c.json,'$.match.teams') t
		WHERE json_type(t.value,'$.rating')='integer'`)
		.all()
		.map((row) => ratingRow.parse(row));
}

const pointsRow = z.object({ points: z.string().nullable() });
const beforeRow = z.object({ team: z.string(), before: z.int() });

/**
 * The points of every club before the fact at `end`: those of now, but for
 * whoever has played since, who had those of before the first of those series.
 */
export function readPointsBefore(db: DatabaseSync, end: number) {
	const { points } = pointsRow.parse(
		db
			.prepare(
				"SELECT json_extract(context, '$.ranking.points') AS points FROM projections_meta",
			)
			.get(),
	);
	if (points === null) return undefined;
	const known = new Map(rankingContext.shape.points.parse(JSON.parse(points)));
	const since = db
		.prepare(`SELECT team, before FROM projections_ranking_series
			WHERE year = (SELECT json_extract(context, '$.year') FROM projections_meta)
			AND position >= ? ORDER BY position DESC`)
		.all(end);
	for (const row of since) {
		const { team, before } = beforeRow.parse(row);
		known.set(team, before);
	}
	return known;
}

type RankingRows = Pick<Projections, "rankingSeries" | "rankingWeeks">;

export function addRanking(
	db: DatabaseSync,
	{ rankingSeries, rankingWeeks }: RankingRows,
) {
	if (rankingSeries.length) {
		const insert = db.prepare(`INSERT INTO projections_ranking_series
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
		for (const row of rankingSeries)
			insert.run(
				row.year,
				row.position,
				row.team,
				row.week,
				row.opponent,
				row.competition,
				row.stage,
				...row.score,
				row.before,
				row.expected,
				row.k,
				row.m,
				row.change,
			);
	}
	if (rankingWeeks.length) {
		const insert = db.prepare(
			"INSERT INTO projections_ranking_weeks VALUES (?, ?, ?, ?, ?)",
		);
		for (const { year, week, team, points, place } of rankingWeeks)
			insert.run(year, week, team, points, place);
	}
}

const key = { year: z.int(), week: z.int(), team: z.string() };
export const rankingWeekRow = z.object({
	...key,
	points: z.int(),
	place: z.int(),
});
const seriesRow = z.object({
	...key,
	position: z.int(),
	opponent: z.string(),
	competition: z.string(),
	stage: z.string(),
	wins: z.int(),
	losses: z.int(),
	before: z.int(),
	expected: z.int(),
	k: z.int(),
	m: z.int(),
	change: z.int(),
});

export function seriesOf(row: unknown): RankingRows["rankingSeries"][number] {
	const { wins, losses, ...data } = seriesRow.parse(row);
	return { ...data, score: [wins, losses] };
}

const standing = rankingWeekRow.extend({
	previousPlace: z.int().nullable(),
	previousPoints: z.int().nullable(),
	bestPlace: z.int(),
});

/** The last two weeks with results, even across a break or a change of year. */
const weeks = `WITH latest AS (
			SELECT year, week FROM projections_ranking_weeks
			ORDER BY year DESC, week DESC LIMIT 1
		), previous AS (
			SELECT year, week FROM projections_ranking_weeks
			WHERE (year, week) < (SELECT year, week FROM latest)
			ORDER BY year DESC, week DESC LIMIT 1
		)`;
const current = `WHERE (w.year, w.week) = (SELECT year, week FROM latest)`;

export function readRankingStandings(db: DatabaseSync) {
	return db
		.prepare(`${weeks}
		SELECT w.*, p.place AS previousPlace, p.points AS previousPoints,
			(SELECT MIN(place) FROM projections_ranking_weeks WHERE team = w.team) AS bestPlace
		FROM projections_ranking_weeks w
		LEFT JOIN projections_ranking_weeks p ON p.team = w.team
			AND (p.year, p.week) = (SELECT year, week FROM previous)
		${current}
		ORDER BY w.place`)
		.all()
		.map((row) => standing.parse(row));
}

const homeRow = standing.pick({ team: true, place: true, previousPlace: true });

export function readHomeRanking(
	db: DatabaseSync,
	limit: number,
	managed: string | null,
	rival: string | null,
) {
	return db
		.prepare(`${weeks}
		SELECT w.team, w.place,
			CASE WHEN w.place <= :limit OR w.team = :managed THEN (
				SELECT p.place FROM projections_ranking_weeks p
				WHERE p.team = w.team AND (p.year, p.week) = (SELECT year, week FROM previous)
			) END AS previousPlace
		FROM projections_ranking_weeks w
		${current} AND (w.place <= :limit OR w.team IN (:managed, :rival))
		ORDER BY w.place`)
		.all({ limit, managed, rival })
		.map((row) => homeRow.parse(row));
}

export function readRankingWeeks(db: DatabaseSync, team: string) {
	return db
		.prepare(`SELECT * FROM projections_ranking_weeks
		WHERE team = ? ORDER BY year, week`)
		.all(team)
		.map((row) => rankingWeekRow.parse(row));
}

export interface RankingWindow {
	readonly year: number;
	readonly week: number;
	readonly limit: number;
	/** The table's tooltip needs the entire week, even when longer than the form. */
	readonly includeWeek?: boolean;
}

export function readRankingSeries(
	db: DatabaseSync,
	team: string,
	{ year, week, limit, includeWeek }: RankingWindow,
) {
	const count = includeWeek
		? `MAX(:limit, (SELECT COUNT(*) FROM projections_ranking_series
			WHERE team = :team AND year = :year AND week = :week))`
		: ":limit";
	return db
		.prepare(`SELECT * FROM projections_ranking_series
		WHERE team = :team AND (year, week) <= (:year, :week)
		ORDER BY year DESC, week DESC, position DESC LIMIT ${count}`)
		.all({ team, year, week, limit })
		.map(seriesOf);
}

export function readRanking(db: DatabaseSync): RankingRows {
	return {
		rankingSeries: db
			.prepare(
				"SELECT * FROM projections_ranking_series ORDER BY year, position, team",
			)
			.all()
			.map(seriesOf),
		rankingWeeks: db
			.prepare(
				"SELECT * FROM projections_ranking_weeks ORDER BY year, week, team",
			)
			.all()
			.map((row) => rankingWeekRow.parse(row)),
	};
}
