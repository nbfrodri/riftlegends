import type { BoardObjective, VerdictGrade } from "@rift-legends/contracts";
import { type Stage, sourcesOf } from "../competition/stage-model";
import {
	type ObjectiveVerdict,
	type PlayedSplits,
	splitField,
	splitStages,
} from "./objectives";
import type { Judged } from "./sacking";

// How a verdict was met or missed, which its trust depends on (#2236): a title
// is worth more than an objective just met, and falling one place or one round
// short, less than falling far. It is worked out of the place each verdict
// keeps, so a career saved before it is judged alike.

type Placement = Extract<BoardObjective, { kind: "placement" }>;

/** The last place of each round of a bracket: who falls in it falls together. */
const ROUND_ENDS: Partial<Record<Stage["play"]["type"], readonly number[]>> = {
	singleElim: [1, 2, 4, 8, 16],
	doubleElim: [1, 2, 3, 4, 6, 8, 12, 16],
};

/** The worst place that meets `target`; none for the last of its split. */
const worstPlace = (target: Placement["target"], playoffs: number) =>
	({ final: 2, top4: 4, top6: 6, playoffs, notLast: undefined })[target];

/** The ids of the stages of a split that take clubs from `stage`. */
const feeds = (stages: readonly Stage[], { id }: Stage) =>
	stages
		.filter((later) =>
			sourcesOf(later).some(
				(source) => "stage" in source && source.stage === id,
			),
		)
		.map((later) => later.id)
		.join();

/**
 * The places of the clubs that fell in the same round as the one in `place`,
 * the best first. Two brackets of the same shape that send their clubs to the
 * same stages are one round, but a split lists them one after the other: the
 * places of their losers follow that order, not how far each club got.
 */
function placesOfRound(
	season: PlayedSplits,
	objective: Placement,
	place: number,
): number[] {
	const stages = splitStages(season, objective);
	const all = [...(splitField(season, objective)?.values() ?? [])];
	const fallen = all.find((own) => own.place === place);
	const stage = fallen && stages[fallen.stage];
	if (!stage || !ROUND_ENDS[stage.play.type]) return [place];
	const shape = (other: Stage) =>
		[other.play.type, other.play.size, feeds(stages, other)].join();
	const twins = stages.map((other) => shape(other) === shape(stage));
	const together = all.filter(
		(own) => twins[own.stage] && own.rank === fallen.rank,
	);
	return [...new Set(together.map((own) => own.place))].sort((a, b) => a - b);
}

/**
 * How `placement` leaves `objective`, `undefined` if just met or far away. The
 * last of its split is always far: a club that never leaves that place would
 * else be missing by little every year, in a split as small as its target.
 */
function placementGrade(
	season: PlayedSplits,
	objective: Placement,
	{ met, placement }: { readonly met: boolean; readonly placement: number },
): VerdictGrade | undefined {
	if (met) return placement === 1 ? "champion" : undefined;
	const last = splitStages(season, objective).at(-1);
	const worst = last && worstPlace(objective.target, last.play.size);
	if (!worst) return undefined;
	const teams = splitField(season, objective)?.size ?? 0;
	if (placement >= teams) return undefined;
	const [best, ...others] = placesOfRound(season, objective, placement);
	if (best === worst + 1) return others.length ? "oneRound" : "onePlace";
	const round = ROUND_ENDS[last.play.type]?.find((end) => end > worst) ?? 0;
	return placement <= round && placement <= last.play.size
		? "oneRound"
		: undefined;
}

/** `verdicts` on `objectives` as the trust reads them. */
export const judged = (
	season: PlayedSplits,
	objectives: readonly BoardObjective[],
	verdicts: readonly ObjectiveVerdict[],
): Judged[] =>
	verdicts.map((verdict) => {
		const { objective: id, met } = verdict;
		const objective = objectives.find((asked) => asked.id === id);
		const grade =
			objective?.kind === "placement" && "placement" in verdict
				? placementGrade(season, objective, verdict)
				: undefined;
		return { id, met, ...(grade && { grade }) };
	});
