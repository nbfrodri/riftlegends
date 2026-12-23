import type { AiManager, CareerTrajectory } from "@rift-legends/contracts";
import { min } from "../math/int";
import type { Fact } from "../server/dispatcher";
import type { Placing } from "./history";
import type { Projections } from "./projections";
import { type TrajectoryRow, trajectory } from "./trajectory";

// Who has managed each AI club (plan 52, V1; #1762): a projection of the facts
// of the takeovers, and the trajectory of one manager told from it with the
// places and titles of its clubs, in the user's own stretches.

/**
 * A step of the AI managers: a season that opens, whose managers go on, or
 * one that takes or loses a club. `day` is the season day reached.
 */
export type ManagerRow =
	| {
			readonly kind: "season";
			readonly position: number;
			readonly year: number;
	  }
	| {
			readonly kind: "hired" | "left";
			readonly position: number;
			readonly year: number;
			readonly day: number;
			readonly team: string;
			readonly manager: string;
			/** Why it left: `null` when it was hired. */
			readonly reason: "sacked" | "replaced" | null;
	  };

/** The row of a hiring or a departure; one that retires leaves no club. */
export function managerRow(
	{ type, position, team, manager, reason }: Fact,
	year: number,
	day: number,
): ManagerRow[] {
	if (team === undefined) return [];
	const left = type === "career.managerLeft";
	return [
		{
			kind: left ? "left" : "hired",
			position,
			year,
			day,
			team: String(team),
			manager: String(manager),
			reason: left ? (reason === "sacked" ? "sacked" : "replaced") : null,
		},
	];
}

/**
 * The club the manager held before the first row about it, and since when. The
 * career's first managers were hired by no fact, and only their state tells
 * the season: for one hired again since, the oldest trace of any manager.
 */
function openingClub(
	manager: AiManager,
	managers: readonly AiManager[],
	rows: readonly ManagerRow[],
) {
	const moves = rows.filter((row) => row.kind !== "season");
	const first = moves.find((row) => row.manager === manager.id);
	if (!first) return { team: manager.team, since: manager.since };
	if (first.kind !== "left") return { team: null, since: first.year };
	return {
		team: first.team,
		since: [
			...managers.map(({ since }) => since),
			...moves.map((r) => r.year),
		].reduce(min, first.year),
	};
}

/** What `row` says of the manager while it holds `team`, if anything. */
function stepOf(
	row: ManagerRow | (Placing & { readonly kind: "result" }),
	team: string | null,
): TrajectoryRow[] {
	switch (row.kind) {
		case "season": {
			const { position, year } = row;
			return team === null
				? []
				: [{ kind: "arrived", position, year, team, day: 0 }];
		}
		case "result":
			return row.team === team ? [row] : [];
		case "hired":
			return [{ ...row, kind: "arrived" }];
		case "left":
			return row.reason === "sacked"
				? [{ ...row, kind: "sacked", reason: row.reason }]
				: [{ ...row, kind: "left" }];
	}
}

/** Every club `manager` has had, as the user's trajectory tells theirs. */
export function managerTrajectory(
	manager: AiManager,
	managers: readonly AiManager[],
	{
		managers: rows,
		placings,
		honours,
	}: Pick<Projections, "managers" | "placings" | "honours">,
): CareerTrajectory {
	const own = rows.filter(
		(row) => row.kind === "season" || row.manager === manager.id,
	);
	const opening = openingClub(manager, managers, rows);
	let team = opening.team;
	const steps: TrajectoryRow[] = [];
	const inOrder = [
		...own,
		...placings.map((placing) => ({ kind: "result" as const, ...placing })),
	].sort((a, b) => a.position - b.position);
	for (const row of inOrder) {
		// Until the career had managers, and without a club, there is nothing to tell.
		if (row.year >= opening.since) steps.push(...stepOf(row, team));
		if (row.kind === "hired") team = row.team;
		if (row.kind === "left") team = null;
	}
	const { stints } = trajectory({ trajectory: steps, honours });
	// The verdicts of an AI club leave no fact (K6).
	return { stints: stints.map((stint) => ({ ...stint, objectives: null })) };
}
