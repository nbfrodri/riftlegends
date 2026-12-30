import { drawStage } from "./bracket-draw";
import type { StageOutcomes } from "./qualification";
import {
	drawStageGroup,
	keptEntrants,
	openingPairs,
	type StageDraw,
	seedGroups,
	seedStage,
} from "./stage-draw";
import { type StageSeed, stageEntries } from "./stage-entries";
import {
	drawnGroup,
	type StageGraph,
	type StageRef,
	stageKey,
} from "./stage-model";

export { buildStageGraph } from "./stage-graph";
export { stageKey } from "./stage-model";

type Resolution =
	| Exclude<ReturnType<typeof stageEntries>, { status: "listed" }>
	| {
			status: "ready";
			entrants: readonly StageSeed[];
			groups: readonly (readonly string[])[] | undefined;
			relaxed: readonly "league"[];
			/** The draw that ordered the seeds, if the stage has one. */
			draw?: StageDraw;
	  };

/**
 * Resolve the seed list from the supplied results without updating the season.
 * A draw already made (`kept`) is not drawn again: it orders the seeds.
 */
export function resolveStage(
	graph: StageGraph,
	ref: StageRef,
	outcomes: StageOutcomes,
	rootSeed: number,
	season: number,
	kept?: StageDraw,
): Resolution {
	const node = graph.nodes.get(stageKey(ref));
	if (!node)
		return {
			status: "error",
			error: { code: "invalid-stage-ref", params: { ...ref } },
		};
	const listed = stageEntries(graph, node, outcomes);
	if (listed.status !== "listed") return listed;
	const ordered = listed.entries;
	if (kept)
		return {
			status: "ready",
			entrants: keptEntrants(ordered, kept),
			groups: undefined,
			relaxed: kept.kind ? kept.relaxed : [],
			draw: kept,
		};
	const group = drawnGroup(node);
	if (group) {
		const { entrants, relaxed } = drawStageGroup(
			node,
			ordered,
			group,
			rootSeed,
			season,
		);
		return {
			status: "ready",
			entrants,
			groups: undefined,
			relaxed,
			draw: {
				kind: "pots",
				tiers: entrants.map(({ team, pot }) => ({ team, tier: pot })),
				pairs: openingPairs(
					node,
					entrants.map(({ team }) => team),
				),
				relaxed: [...relaxed],
			},
		};
	}
	const drawn = drawStage(graph, node, ordered, outcomes, rootSeed, season);
	const seeded = drawn?.entrants ?? seedStage(node, ordered, rootSeed, season);
	const { groups, relaxed } = seedGroups(node, seeded);
	const groupOf = new Map(
		groups?.flatMap((teams, index) =>
			teams.map((team) => [team, index + 1] as const),
		),
	);
	return {
		status: "ready",
		entrants: seeded.map((entry) => ({
			...entry,
			group: groupOf.get(entry.team),
		})),
		groups,
		relaxed,
		...(drawn && { draw: drawn.draw }),
	};
}
