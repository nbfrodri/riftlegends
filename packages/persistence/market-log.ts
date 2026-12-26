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
