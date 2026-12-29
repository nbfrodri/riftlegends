import { indexContent, selectedChampions } from "../../content/content-index";
import { type AiContext, type Component, nonzeroComponents } from "../context";
import { fixedParts } from "../fixed-parts";
import { lanePoints, readBestLane } from "./best-lane";
import { flexFor } from "./flex";
import { rivalsByRole } from "./matchup";
import {
	firstPickPoints,
	keepableLanes,
	keepCost,
	lastPickPoints,
	orderPlan,
} from "./side";

/**
 * Scores the candidates of one decision. What does not depend on the
 * candidate (picks, rosters, lane assignment, unavailable champions) is
 * worked out once, so scoring every free champion stays cheap.
 */
export function pickScorer(ctx: AiContext) {
	const index = indexContent(ctx.content);
	const own = ctx.picks[ctx.team] ?? [];
	const enemy = ctx.picks[ctx.rival] ?? [];
	const allies = selectedChampions(own, index.champions);
	const rivals = selectedChampions(enemy, index.champions);
	const roster = index.rosters.get(ctx.team);
	const unavailable = new Set([
		...own,
		...enemy,
		...ctx.bans.filter((b) => b !== null),
	]);
	const flexOf = flexFor(allies, roster, unavailable);
	const parts = fixedParts(ctx);
	const rivalsIn = rivalsByRole(rivals);
	const lane = lanePoints();
	const scores = {
		meta: 0,
		comfort: 0,
		matchup: 0,
		synergy: 0,
		composition: 0,
		flex: 0,
		identity: 0,
		fearlessReserve: 0,
		firstPick: 0,
		lastPick: 0,
		sideObjectives: 0,
	};
	const plan = orderPlan(ctx);
	const keep =
		plan === "keep" ? keepCost(keepableLanes(allies), rivals) : undefined;
	/** Fills a shared record: read it before scoring the next champion. */
	return (champion: string): typeof scores | undefined => {
		const part = parts(champion);
		const { candidate } = part;
		if (!candidate) return undefined;
		readBestLane(lane, part.lanes, rivalsIn, keep);
		scores.meta = lane.meta;
		scores.comfort = lane.comfort;
		scores.matchup = lane.matchup;
		scores.flex = part.flexRoles ? flexOf(candidate, part.flexRoles) : 0;
		scores.synergy = part.synergy;
		scores.composition = part.composition;
		scores.identity = part.identity;
		scores.fearlessReserve = part.fearless;
		scores.sideObjectives = part.sideObjectives;
		scores.firstPick = firstPickPoints(plan, scores.flex, scores.meta);
		scores.lastPick = lastPickPoints(plan, scores.matchup, lane.keep);
		return scores;
	};
}

/** `scorePick` for many champions of the same decision. */
export function pickComponents(ctx: AiContext) {
	const score = pickScorer(ctx);
	return (champion: string): Component[] => {
		const scores = score(champion);
		return scores ? nonzeroComponents(scores) : [];
	};
}

export function scorePick(ctx: AiContext, champion: string): Component[] {
	return pickComponents(ctx)(champion);
}

/** Sum of the points `scorePick` would give; 0 for an unknown champion. */
export function pickTotal(
	score: ReturnType<typeof pickScorer>,
	champion: string,
) {
	let total = 0;
	const scores: Readonly<Record<string, number>> | undefined = score(champion);
	if (!scores) return 0;
	for (const key in scores) total += scores[key] as number;
	return total;
}
