import { indexContent, type Roster, selectedChampions } from "../content-index";
import { type AiContext, type Component, nonzeroComponents } from "../context";
import { type OpenLanes, openLanesFor, roleMask } from "../lanes";
import { canAssign } from "../positions";
import { synergyWith } from "./synergy";
import { targetBan } from "./target-ban";
import { threatBan } from "./threat-ban";

/**
 * Scores the bans of one decision: what does not depend on the champion is
 * worked out once. Undefined for a champion without points to give.
 */
export function banScores(ctx: AiContext) {
	const index = indexContent(ctx.content);
	const enemy = ctx.picks[ctx.rival] ?? [];
	const rivals = selectedChampions(enemy, index.champions);
	const allies = selectedChampions(ctx.picks[ctx.team] ?? [], index.champions);
	const roster = index.rosters.get(ctx.rival);
	const synergyOf = synergyWith(index, enemy, ctx.bans);
	const openLanes = openLanesFor(
		index,
		ctx.rival,
		roleMask((role) => canAssign(rivals, role)),
	);
	return (champion: string): Record<string, number> | undefined => {
		const candidate = index.champions.get(champion);
		if (!candidate) return undefined;
		const open = openLanes(champion);
		if (open.lanes.length === 0) return undefined;
		return {
			meta: open.metaTop,
			synergy: synergyOf(champion),
			targetBan: ctx.knowsRivalPools ? targetOf(open, roster, champion) : 0,
			threatBan: threatBan(candidate, allies, ctx.step),
		};
	};
}

const targets = new WeakMap<OpenLanes, number>();
/** `targetBan` of the rival's open lanes of a champion, read once per lanes. */
function targetOf(open: OpenLanes, roster: Roster | undefined, id: string) {
	let points = targets.get(open);
	if (points === undefined) {
		points = targetBan(true, roster, open.roles, id);
		targets.set(open, points);
	}
	return points;
}

/** `banScores` as the breakdown of each champion. */
export function banScorer(ctx: AiContext) {
	const score = banScores(ctx);
	return (champion: string): Component[] => {
		const scores = score(champion);
		return scores ? nonzeroComponents(scores) : [];
	};
}

export const scoreBan = (ctx: AiContext, champion: string): Component[] =>
	banScorer(ctx)(champion);
