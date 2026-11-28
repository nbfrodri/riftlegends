import type { Role } from "@rift-legends/contracts";
import { max } from "../../math";
import { indexContent, selectedChampions } from "../content-index";
import { type AiContext, type Component, nonzeroComponents } from "../context";
import { canAssign } from "../positions";
import { meta } from "./meta";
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
	const open = new Map<Role, boolean>();
	const canTake = (role: Role) => {
		let ok = open.get(role);
		if (ok === undefined) {
			ok = canAssign(rivals, role);
			open.set(role, ok);
		}
		return ok;
	};
	return (champion: string): Record<string, number> | undefined => {
		const candidate = index.champions.get(champion);
		if (!candidate) return undefined;
		const positions = candidate.positions.filter((p) => canTake(p.role));
		if (positions.length === 0) return undefined;
		return {
			meta: positions.reduce((best, p) => max(best, meta(p.tier)), 0),
			synergy: synergyOf(champion),
			targetBan: targetBan(
				ctx.knowsRivalPools,
				roster,
				positions.map((p) => p.role),
				champion,
			),
			threatBan: threatBan(candidate, allies, ctx.step),
		};
	};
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
