import type { Emitted } from "../server/dispatcher";
import type { RunningSeason } from "./handlers";
import type { StageOutcomes } from "./qualification";
import { advanceStage, type StageProgress } from "./season-stages";
import type { Played } from "./season-tables";
import { recordQualifications } from "./season-views";
import { type StageGraph, type StageNode, stageKey } from "./stage-model";

const isStageReady = (
	graph: StageGraph,
	node: StageNode,
	outcomes: StageOutcomes,
) =>
	[...(graph.dependencies.get(stageKey(node.ref)) ?? [])].every((key) =>
		outcomes.has(key),
	);

/** A stage that has not finished and has something new: its teams or a result. */
const canAdvance = (
	graph: StageGraph,
	node: StageNode,
	outcomes: StageOutcomes,
	previous: StageProgress | undefined,
	hasResults: boolean,
) =>
	!previous?.done &&
	(!previous || hasResults) &&
	isStageReady(graph, node, outcomes);

/** What the stage announces: its draw, its next Swiss round and its end. */
function stageFacts(
	{ ref }: StageNode,
	{ progress, drawn, paired }: ReturnType<typeof advanceStage>,
): Emitted[] {
	const facts = [drawn, paired].filter((fact) => fact !== undefined);
	if (progress?.done)
		facts.push({
			type: "competition.stageFinished",
			...ref,
			standings: progress.standings.rows,
		});
	return facts;
}

/** Advances every stage that the day's results unlock, until none moves. */
export function updateStages(
	season: RunningSeason,
	today: ReadonlyMap<string, readonly Played[]>,
	facts: Emitted[],
) {
	const { graph } = season;
	const stages = new Map(season.stages);
	const outcomes = new Map(season.outcomes);
	const unread = new Set(today.keys());
	const calendar = new Map(
		season.calendar.map((stage) => [stageKey(stage.ref), stage]),
	);
	const advance = (
		key: string,
		node: StageNode,
		previous: StageProgress | undefined,
	) => {
		const window = calendar.get(key);
		const format = season.formats[node.competitionIndex];
		if (!window || !format) throw new Error(`Missing stage format for ${key}`);
		return advanceStage(
			graph,
			node,
			outcomes,
			window,
			previous,
			[...(previous?.played ?? []), ...(today.get(key) ?? [])],
			season.seed,
			season.year,
			format.tiebreakerBestOf,
		);
	};
	let advanced = true;
	while (advanced) {
		advanced = false;
		for (const [key, node] of graph.nodes) {
			const previous = stages.get(key);
			if (!canAdvance(graph, node, outcomes, previous, unread.has(key)))
				continue;
			const next = advance(key, node, previous);
			if (next.error) return { ok: false as const, error: next.error };
			if (!next.progress) continue;
			advanced = true;
			unread.delete(key);
			stages.set(key, next.progress);
			if (next.progress.done) outcomes.set(key, next.progress);
			facts.push(...stageFacts(node, next));
		}
	}
	const next = { ...season, stages, outcomes };
	return {
		ok: true as const,
		season: { ...next, qualifications: recordQualifications(next, facts) },
	};
}
