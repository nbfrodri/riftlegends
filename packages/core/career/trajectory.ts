import type { Projections } from "./projections";

// The manager's trajectory (plan 14 §6, S8, Y1 to Y3): the club of each
// stretch of each season, its dates, its results, objectives, titles and the
// sacking, read from the projection of the career's facts. Reputation is not
// in it: it is recomputed from the facts, never stored (R3).

/**
 * One step of the manager's trajectory (plan 14 §6, Y1): arriving at a club,
 * a stage the club finished, an objective resolved or a sacking. `day` is the
 * season day reached. Appended in the order of the facts.
 */
export type TrajectoryRow =
	| {
			readonly kind: "arrived";
			/** Of its fact: the stretch starts there, and titles before are not its own. */
			readonly position: number;
			readonly year: number;
			readonly team: string;
			readonly day: number;
	  }
	| {
			readonly kind: "result";
			readonly year: number;
			readonly team: string;
			readonly competition: string;
			readonly stage: string;
			readonly rank: number;
	  }
	| {
			readonly kind: "objective";
			readonly year: number;
			readonly team: string;
			readonly met: boolean;
	  }
	| {
			readonly kind: "sacked";
			/** Of its fact: nothing the club does from there on counts. */
			readonly position: number;
			readonly year: number;
			readonly team: string;
			readonly day: number;
			readonly reason: string;
	  }
	| {
			/** Leaving a club without a sacking: only of an AI manager (plan 52, H2). */
			readonly kind: "left";
			readonly position: number;
			readonly year: number;
			readonly team: string;
			readonly day: number;
	  };

/** A stretch of a season with one club; a change of club starts another. */
interface TrajectoryStint {
	readonly year: number;
	readonly team: string;
	/** The season day the manager arrived, `null` if the season opened there. */
	readonly from: number | null;
	/** The season day the next club took over or of the sacking, `null` while it lasts. */
	readonly to: number | null;
	readonly results: readonly {
		readonly competition: string;
		readonly stage: string;
		readonly rank: number;
	}[];
	readonly objectives: { readonly met: number; readonly missed: number };
	/** Competitions the club won in the stretch. */
	readonly trophies: readonly string[];
	readonly sacked: { readonly reason: string } | null;
}

interface Trajectory {
	readonly stints: readonly TrajectoryStint[];
}

type Draft = {
	-readonly [K in keyof TrajectoryStint]: TrajectoryStint[K];
} & {
	results: { competition: string; stage: string; rank: number }[];
	trophies: string[];
	objectives: { met: number; missed: number };
};

/** The positions of the facts a stint covers, both ends out. */
interface Span {
	readonly from: number;
	until: number;
}

type Row<K extends TrajectoryRow["kind"]> = Extract<TrajectoryRow, { kind: K }>;

function arrive(stints: Draft[], spans: Span[], row: Row<"arrived">) {
	const previous = stints.at(-1);
	if (previous?.year === row.year) previous.to ??= row.day;
	const left = spans.at(-1);
	if (left && row.position < left.until) left.until = row.position;
	spans.push({ from: row.position, until: Number.POSITIVE_INFINITY });
	stints.push({
		year: row.year,
		team: row.team,
		// The rows of a season that opens are on day 0.
		from: row.day === 0 ? null : row.day,
		to: null,
		results: [],
		objectives: { met: 0, missed: 0 },
		trophies: [],
		sacked: null,
	});
}

/** Adds what happened at the club to the stint it is still in. */
function record(
	stint: Draft,
	span: Span,
	row: Exclude<TrajectoryRow, { kind: "arrived" }>,
) {
	if (row.kind === "result") {
		const { competition, stage, rank } = row;
		stint.results.push({ competition, stage, rank });
	} else if (row.kind === "objective") {
		stint.objectives[row.met ? "met" : "missed"]++;
	} else {
		if (row.kind === "sacked") stint.sacked = { reason: row.reason };
		stint.to = row.day;
		span.until = row.position;
	}
}

/** The trajectory the rows of the projection tell, in the order of the facts. */
export function trajectory({
	trajectory: rows,
	honours,
}: Pick<Projections, "trajectory" | "honours">) {
	const stints: Draft[] = [];
	const spans: Span[] = [];
	for (const row of rows as readonly TrajectoryRow[]) {
		if (row.kind === "arrived") {
			arrive(stints, spans, row);
			continue;
		}
		const stint = stints.at(-1);
		const span = spans.at(-1);
		if (stint && span && stint.to === null) record(stint, span, row);
	}
	for (const { competition, team, position } of honours) {
		const stint =
			stints[
				spans.findIndex(
					({ from, until }) => from < position && position < until,
				)
			];
		if (stint?.team === team) stint.trophies.push(competition);
	}
	return { stints } satisfies Trajectory;
}
