import { expect, test } from "vitest";
import { type Played, stageTables } from "./season-tables";
import { buildStageGraph } from "./stage-graph";
import { type StageRef, stageKey } from "./stage-model";

// A finished table only sends a tie to tiebreaker series when it falls across
// a cut: an end of the places that the next stages or the events take from it.

const ids = ["a", "b", "c", "d"];
const teams = ids.map((id, index) => ({
	id,
	competition: "league",
	region: "region",
	rank: index + 1,
}));
const split = {
	id: "split",
	window: { startWeek: 0, weeks: 2, matchDays: 7, maxSeriesPerDay: 4 },
	entrants: { kind: "fixed", teams: ids },
	play: { type: "roundRobin", size: 4, rounds: 1, bestOf: 1 },
};
const next = (from: number, to: number) => ({
	id: "playoffs",
	window: { ...split.window, startWeek: 2 },
	entrants: { kind: "standing", stage: "split", from, to },
	play: { type: "singleElim", size: 2, bestOf: [1] },
});
const cup = (count: number) => ({
	id: "cup",
	kind: "international",
	verified: false,
	tiebreak: [],
	stages: [
		{
			id: "final",
			window: { ...split.window, startWeek: 4 },
			entrants: { kind: "qualified", competition: "cup" },
			play: {
				type: "roundRobin",
				size: count,
				rounds: 1,
				bestOf: 1,
			},
		},
	],
});

/** `a` and `b` finish level, and so do `c` and `d`. */
const played = (
	[
		["a", "c"],
		["a", "d"],
		["b", "c"],
		["b", "d"],
	] as const
).map(
	([winner, loser], index): Played => ({
		fixture: {
			id: `round-${index}`,
			teams: [winner, loser],
			round: 1,
			bestOf: 1,
			priority: winner,
		},
		winner,
		result: { a: winner, b: loser, winsA: 1, winsB: 0, groupPoints: 1 },
	}),
);

function pendingTies(competition: object, ...events: object[]) {
	const formats = [
		{
			id: "league",
			kind: "league",
			verified: false,
			tiebreak: ["seriesWins", "tiebreakerSeries", "draw"],
			...competition,
		},
		...events,
	];
	const built = buildStageGraph(formats, teams);
	if (!built.ok) throw new Error(JSON.stringify(built.error));
	const ref: StageRef = { competition: "league", stage: "split" };
	const node = built.graph.nodes.get(stageKey(ref));
	if (!node) throw new Error("No split");
	return stageTables(
		built.graph,
		node,
		new Map(),
		ids.map((id) => ({ id })),
		undefined,
		played,
		7,
		2026,
		true,
	).pending;
}

const slot = (rule: string, count: number) => ({
	to: "cup",
	rule,
	stage: "split",
	count,
	cascade: "next",
});

test("nothing is played off when no place is at stake", () => {
	expect(pendingTies({ stages: [split] })).toEqual([]);
	expect(pendingTies({ stages: [split, next(1, 2)] })).toEqual([]);
});

test("both ends of the places of the next stage are cuts", () => {
	const across = { stages: [split, next(2, 3)] };
	expect(pendingTies(across)).toEqual([
		{ a: "a", b: "b" },
		{ a: "c", b: "d" },
	]);
});

test("a cut also falls after the places an event takes from the table", () => {
	const three = { stages: [split], slots: [slot("standing", 3)] };
	expect(pendingTies(three, cup(3))).toEqual([{ a: "c", b: "d" }]);
});

test("the places an event gives by season points are not a cut", () => {
	const three = { stages: [split], slots: [slot("points", 3)] };
	expect(pendingTies(three, cup(3))).toEqual([]);
});
