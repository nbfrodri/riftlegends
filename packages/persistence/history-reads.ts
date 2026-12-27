import type { DatabaseSync } from "node:sqlite";
import type { FinalRecord, HistoryRows } from "@rift-legends/core";
import { z } from "zod";
import {
	honourOf,
	moveOf,
	placingRow,
	readTitles,
	splitRosterRow,
} from "./history";

// What the history of the career is told from (plan 27, §3.5; #1722): only
// the rows of what is asked, whatever the career has played (H4).

/** Whose history: a year's, a club's or that of a player now at `club`. */
export type HistoryOf =
	| { readonly year: number }
	| { readonly team: string }
	| { readonly player: string; readonly club: string | null };

type Values = readonly (string | number | null)[];
/** The condition of each table, and what it is bound to. */
interface Conditions {
	readonly titles: string;
	/** `null` reads none. */
	readonly honours: string | null;
	readonly placings: string;
	readonly rosters: string;
	/** Of the clubs whose squad or coach is told. */
	readonly moves: string;
	readonly values: { readonly [K in "rows" | "moves"]: Values };
}

const inClubs = (clubs: string) => `"from" IN (${clubs}) OR "to" IN (${clubs})`;

function conditionsOf(of: HistoryOf): Conditions {
	if ("year" in of) {
		const { year } = of;
		// Whoever retired leaves no club, so no club's moves tell it.
		const winners = "SELECT team FROM projections_titles WHERE year = ?1";
		return {
			titles: "year = ?1",
			honours: "year = ?1",
			placings: "year = ?1",
			rosters: "year = ?1",
			moves: `${inClubs(winners)} OR ("from" IS NULL AND "to" IS NULL)`,
			values: { rows: [year], moves: [year] },
		};
	}
	if ("team" in of) {
		const { team } = of;
		return {
			titles: "team = ?1 OR runner_up = ?1",
			honours: null,
			placings: `(year, competition) IN
				(SELECT year, competition FROM projections_placings WHERE team = ?1)`,
			rosters: "team = ?1",
			moves: inClubs("?1"),
			values: { rows: [team], moves: [team] },
		};
	}
	const { player, club } = of;
	const played = `(year, competition) IN
		(SELECT year, competition FROM projections_rosters WHERE player = ?1)`;
	const clubs = `SELECT team FROM projections_rosters WHERE player = ?1
		UNION SELECT ?2`;
	return {
		titles: played,
		honours: played,
		placings: played,
		rosters: played,
		moves: `person = ?1 OR ${inClubs(clubs)}`,
		values: { rows: [player], moves: [player, club] },
	};
}

export function readHistoryRows(db: DatabaseSync, of: HistoryOf): HistoryRows {
	const { titles, honours, placings, rosters, moves, values } =
		conditionsOf(of);
	const read = (table: string, where: string, order: string) =>
		db
			.prepare(
				`SELECT * FROM projections_${table} WHERE ${where} ORDER BY ${order}`,
			)
			.all(...(table === "moves" ? values.moves : values.rows));
	return {
		titles: readTitles(db, `WHERE ${titles}`, ...values.rows),
		honours:
			honours === null
				? []
				: read("honours", honours, "year, competition").map(honourOf),
		placings: read("placings", placings, "year, competition, stage, team").map(
			(row) => placingRow.parse(row),
		),
		rosters: read(
			"rosters",
			rosters,
			"year, competition, team, player, role, split",
		).map((row) => splitRosterRow.parse(row)),
		moves: read("moves", moves, "position, rowid").map(moveOf),
	};
}

const finalRow = z.object({ id: z.string(), games: z.string() });
const finalGames = z.array(
	z.object({
		lines: z.array(z.object({ player: z.string(), team: z.string() })),
	}),
);

/**
 * The last series of a stage, which decided it if it has a final, of the
 * closed season `year` or of the one in play. Its row is found by its key: a
 * series id is the JSON of its competition, its stage and its own (#1359).
 */
export function readFinalSeries(
	db: DatabaseSync,
	{ competition, stage }: { competition: string; stage: string },
	year?: number,
): FinalRecord | undefined {
	const closed = year === undefined ? "" : `${year}:`;
	const prefix = `${closed}${JSON.stringify([competition, stage]).slice(0, -1)},`;
	const row = db
		.prepare(
			`SELECT id, json_extract(record, '$.games') AS games FROM series
			WHERE id >= ? AND id < ? ORDER BY rowid DESC LIMIT 1`,
		)
		.get(prefix, `${prefix}\u{10FFFF}`);
	if (!row) return undefined;
	const { id, games } = finalRow.parse(row);
	return {
		series: id.slice(closed.length),
		games: finalGames.parse(JSON.parse(games)).map(({ lines }) => lines),
	};
}
