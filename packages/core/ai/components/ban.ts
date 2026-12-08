import {
	indexContent,
	type Roster,
	selectedChampions,
} from "../../content/content-index";
import { phaseAt } from "../../draft-rules/order";
import { type AiContext, type Component, nonzeroComponents } from "../context";
import { type OpenLanes, openLanesFor, roleMask } from "../lanes";
import { canAssign } from "../positions";
import { recentValues } from "../recent";
import { synergyWith } from "./synergy";
import { targetBan } from "./target-ban";
import { threatBan } from "./threat-ban";

type BanRecord = Readonly<Record<string, number>>;
type Index = ReturnType<typeof indexContent>;

/** Recent decisions: a team bans with the same picks on the board several times. */
const recent = new WeakMap<
	Index,
	(
		key: string,
		make: () => Map<string, BanRecord | undefined>,
	) => Map<string, BanRecord | undefined>
>();

/**
 * Scores the bans of one decision: what does not depend on the champion is
 * worked out once. Undefined for a champion without points to give. The
 * records only depend on the picks, the rival and the ban phase, so the bans
 * of a draft with the same picks share them, as do the first bans of every
 * game against the same rival.
 */
export function banScores(ctx: AiContext) {
	const index = indexContent(ctx.content);
	const enemy = ctx.picks[ctx.rival] ?? [];
	const own = ctx.picks[ctx.team] ?? [];
	const liveEnemy = enemy.filter((id) => !ctx.bans.includes(id));
	const doubled = phaseAt(ctx.step) === "bans2";
	let records = recent.get(index);
	if (!records) {
		records = recentValues(128);
		recent.set(index, records);
	}
	const known = records(
		JSON.stringify([
			ctx.rival,
			ctx.knowsRivalPools,
			doubled,
			enemy,
			liveEnemy,
			own,
		]),
		() => new Map(),
	);
	let read: ((champion: string) => BanRecord | undefined) | undefined;
	const compute = () => {
		const rivals = selectedChampions(enemy, index.champions);
		const allies = selectedChampions(own, index.champions);
		const roster = index.rosters.get(ctx.rival);
		const synergyOf = synergyWith(index, liveEnemy, []);
		const openLanes = openLanesFor(
			index,
			ctx.rival,
			roleMask((role) => canAssign(rivals, role)),
		);
		return (champion: string): BanRecord | undefined => {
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
	};
	return (champion: string): BanRecord | undefined => {
		if (known.has(champion)) return known.get(champion);
		read ??= compute();
		const record = read(champion);
		known.set(champion, record);
		return record;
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
function banScorer(ctx: AiContext) {
	const score = banScores(ctx);
	return (champion: string): Component[] => {
		const scores = score(champion);
		return scores ? nonzeroComponents(scores) : [];
	};
}

export const scoreBan = (ctx: AiContext, champion: string): Component[] =>
	banScorer(ctx)(champion);
