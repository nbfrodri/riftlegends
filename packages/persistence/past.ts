import type { DatabaseSync } from "node:sqlite";
import type { PastRows, SeasonDay } from "@rift-legends/core";
import { z } from "zod";
import { readRecordRows } from "./history";
import { readManagerRows, readTrajectoryRows } from "./projection-reads";
import { readPointsBefore } from "./ranking";
import { factOf } from "./rows";

// The career as it was when a day had not started yet (plan 55, §5; #2085).
// The projections go up to the last command, which may have left today half
// played: only the rows of before today's first series count.

const yearRow = z.object({ year: z.int().nullable() });

/** The season the projections are in, `null` before the first. */
const yearOf = (db: DatabaseSync) =>
	yearRow.parse(
		db
			.prepare(
				"SELECT json_extract(context, '$.year') AS year FROM projections_meta",
			)
			.get(),
	).year;

/**
 * The position of the first series of the season in play from `day` on; every
 * row counts without one. It walks back from the last fact, so it reads no
 * more than what was played since.
 */
function firstSeriesFrom(db: DatabaseSync, day: number) {
	const played = db
		.prepare(`SELECT fact FROM facts WHERE type IN
			('season.created', 'competition.seriesRecorded', 'competition.seriesPending')
			ORDER BY position DESC`)
		.iterate();
	let first = Number.MAX_SAFE_INTEGER;
	for (const row of played) {
		const fact = factOf(row.fact);
		if (fact.type === "season.created" || z.int().parse(fact.day) < day) break;
		first = fact.position;
	}
	return first;
}

/** What the career's file tells of before the day `before`. */
export function readPast(db: DatabaseSync, { year, day }: SeasonDay): PastRows {
	const playing = yearOf(db);
	if (playing !== null && year < playing)
		throw new RangeError(`The season ${year} is already closed`);
	const end =
		year === playing ? firstSeriesFrom(db, day) : Number.MAX_SAFE_INTEGER;
	const isBefore = (row: { readonly position: number }) => row.position < end;
	return {
		rankingPoints: () => readPointsBefore(db, end),
		recordRows: (player) => readRecordRows(db, { player, end }),
		managerRows: (manager, team) => {
			const rows = readManagerRows(db, manager, team);
			return {
				managers: rows.managers.filter(isBefore),
				placings: rows.placings.filter(isBefore),
				honours: rows.honours.filter(isBefore),
			};
		},
		trajectoryRows: () => {
			const { trajectory, honours } = readTrajectoryRows(db);
			return {
				// Its results and objectives have no position to tell them apart.
				trajectory: trajectory.filter(
					(row) => "position" in row && isBefore(row),
				),
				honours: honours.filter(isBefore),
			};
		},
	};
}
