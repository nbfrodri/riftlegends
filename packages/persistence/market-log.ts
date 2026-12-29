import type { DatabaseSync } from "node:sqlite";
import { factOf, position } from "./rows";

// The facts the market's log is told from (plan 17, G1 and V1; #1887, #1888).
// Facts have no index by type, so the read starts where the window opened: its
// cost is that of a season at most, however long the career is.

export interface LogStart {
	readonly year: number;
	/** The week of the ranking the first day belongs to. */
	readonly week: number;
}

/** The last series before `week`, or that of the season before. */
function lastSeriesBefore(db: DatabaseSync, { year, week }: LogStart) {
	const read = (where: string, ...values: number[]) =>
		db
			.prepare(
				`SELECT position FROM projections_ranking_series
				WHERE ${where} ORDER BY year DESC, position DESC LIMIT 1`,
			)
			.get(...values);
	const row =
		read("year = ? AND week < ?", year, week) ?? read("year < ?", year);
	return row ? position.parse(row).position : -1;
}

/**
 * The fact of `type` that the season `year` told, or that of the one in play.
 * It stops at the first: a preseason's is read without the rest of its year.
 */
export function readFactOfYear(db: DatabaseSync, year: number, type: string) {
	const start = lastSeriesBefore(db, { year, week: 0 });
	const end = lastSeriesBefore(db, { year: year + 1, week: 0 });
	const row = db
		.prepare(
			`SELECT fact FROM facts WHERE position > ? AND (? OR position <= ?)
			AND type = ? ORDER BY position LIMIT 1`,
		)
		// Without a series of its own yet, it is the season in play.
		.get(start, end === start ? 1 : 0, end, type);
	return row && factOf(row.fact);
}

/** The facts of `types` told since the week of `start`, in order. */
export const readFactsSince = (
	db: DatabaseSync,
	start: LogStart,
	types: readonly string[],
) =>
	db
		.prepare(
			`SELECT fact FROM facts WHERE position > ?
			AND type IN (${types.map(() => "?").join(", ")}) ORDER BY position`,
		)
		.all(lastSeriesBefore(db, start), ...types)
		.map((row) => factOf(row.fact));
