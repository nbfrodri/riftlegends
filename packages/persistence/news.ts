import type { DatabaseSync } from "node:sqlite";
import type { CareerWeek, NewsRows } from "@rift-legends/core";
import { z } from "zod";
import { rankingWeekRow, seriesOf } from "./ranking";
import { factOf } from "./rows";

// The weeks of the news (plan 22; #2043): where each one starts among the
// facts, so that reading one never goes through the rest of the career.

export const WEEKS_TABLE = `
CREATE TABLE projections_weeks (
	year INTEGER NOT NULL,
	week INTEGER NOT NULL,
	position INTEGER NOT NULL,
	PRIMARY KEY (year, week)
) STRICT, WITHOUT ROWID;
`;

const weekRow = z.object({
	year: z.int(),
	week: z.int(),
	position: z.int(),
});

export function addWeeks(db: DatabaseSync, weeks: readonly CareerWeek[]) {
	if (!weeks.length) return;
	const insert = db.prepare("INSERT INTO projections_weeks VALUES (?, ?, ?)");
	for (const { year, week, position } of weeks)
		insert.run(year, week, position);
}

export const readWeeks = (db: DatabaseSync): CareerWeek[] =>
	db
		.prepare("SELECT * FROM projections_weeks ORDER BY year, week")
		.all()
		.map((row) => weekRow.parse(row));

/** What the news of a week are told from, up to the fact `end`. */
export function readNewsRows(
	db: DatabaseSync,
	{ year, week, position }: CareerWeek,
	end: number | undefined,
	types: readonly string[],
): NewsRows {
	const until = end ?? Number.MAX_SAFE_INTEGER;
	const facts = db
		.prepare(
			`SELECT fact FROM facts WHERE position >= ? AND position < ?
			AND type IN (${types.map(() => "?").join(", ")}) ORDER BY position`,
		)
		.all(position, until, ...types)
		.map((row) => factOf(row.fact));
	const series = db
		.prepare(
			`SELECT * FROM projections_ranking_series
			WHERE year = ? AND position >= ? AND position < ? AND wins > losses
			ORDER BY position`,
		)
		.all(year, position, until)
		.map(seriesOf);
	const [now, before] = db
		.prepare(
			`SELECT * FROM projections_ranking_weeks
			WHERE place = 1 AND (year, week) <= (?, ?)
			ORDER BY year DESC, week DESC LIMIT 2`,
		)
		.all(year, week)
		.map((row) => rankingWeekRow.parse(row));
	// A week without series has no table of its own.
	const own = now?.year === year && now.week === week;
	return {
		facts,
		series,
		leaders: own ? [now, ...(before ? [before] : [])] : [],
	};
}
