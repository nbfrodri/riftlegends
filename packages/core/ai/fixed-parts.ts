import { ROLES, type Role } from "@rift-legends/contracts";
import {
	type Champion,
	indexContent,
	selectedChampions,
} from "../content/content-index";
import { SCALE } from "../math/fixed";
import { compositionFor } from "./components/composition";
import { fearlessReserveFor } from "./components/fearless-reserve";
import { identityFor } from "./components/identity";
import { sideObjectivePoints } from "./components/map-side";
import { orderPlan, securePoints } from "./components/side";
import { synergyWith } from "./components/synergy";
import type { AiContext } from "./context";
import { type Lane, openLanesFor, roleMask } from "./lanes";
import { canAssign } from "./positions";
import { recentValues } from "./recent";

/** What a champion scores for a team whatever the rival picks. */
export interface FixedPart {
	readonly candidate: Champion | undefined;
	/** The lanes it can still fill. */
	readonly lanes: readonly Lane[];
	readonly synergy: number;
	readonly composition: number;
	readonly identity: number;
	readonly fearless: number;
	/** Fit to the objective plan of its map side (issue #364). */
	readonly sideObjectives: number;
	/** Roles worth a flex check, when the roster is trusted. */
	readonly flexRoles: readonly Role[] | undefined;
	readonly flexBound: number;
	/** No pick total above this. */
	readonly bound: number;
}

type Index = ReturnType<typeof indexContent>;

const UNKNOWN: FixedPart = {
	candidate: undefined,
	lanes: [],
	synergy: 0,
	composition: 0,
	identity: 0,
	fearless: 0,
	sideObjectives: 0,
	flexRoles: undefined,
	flexBound: 0,
	bound: 0,
};

/** Recent decisions only: the next turns of a draft read the same parts. */
const recent = new WeakMap<
	Index,
	(key: string, make: () => Map<string, FixedPart>) => Map<string, FixedPart>
>();

/**
 * The parts of each champion's pick total that only depend on the team's own
 * picks, its pick-order plan and the series score. Both teams' decisions in a
 * draft ask for the same ones turn after turn (the look-ahead of one is the
 * next decision of the other), so the last few are kept by those inputs.
 */
export function fixedParts(ctx: AiContext): (champion: string) => FixedPart {
	const index = indexContent(ctx.content);
	const own = ctx.picks[ctx.team] ?? [];
	const liveOwn = own.filter((id) => !ctx.bans.includes(id));
	const plan = orderPlan(ctx);
	const key = JSON.stringify([
		ctx.team,
		plan,
		ctx.side,
		ctx.plan ?? null,
		own,
		liveOwn,
		ctx.fearless,
		ctx.game,
		ctx.wins,
		ctx.winsNeeded,
	]);
	let parts = recent.get(index);
	if (!parts) {
		parts = recentValues(8);
		recent.set(index, parts);
	}
	const known = parts(key, () => new Map());

	let read: ((champion: string) => FixedPart) | undefined;
	const compute = () => {
		const allies = selectedChampions(own, index.champions);
		const trusted = index.rosters.get(ctx.team)?.size === ROLES.length;
		const synergyOf = synergyWith(index, liveOwn, []);
		const composition = compositionFor(allies);
		const identity = identityFor(ctx.content.identities, allies);
		const fearlessOf = fearlessReserveFor(ctx);
		const openLanes = openLanesFor(
			index,
			ctx.team,
			roleMask((role) => canAssign(allies, role)),
		);
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
		return (champion: string): FixedPart => {
			const candidate = index.champions.get(champion);
			if (!candidate) return UNKNOWN;
			const open = openLanes(champion);
			const { lanes } = open;
			const flexRoles = trusted && lanes.length > 1 ? open.roles : undefined;
			const trustedRoles = flexRoles ? open.trusted : 0;
			const flexBound = trustedRoles > 1 ? (trustedRoles - 1) * 2 * SCALE : 0;
			const synergy = synergyOf(champion);
			const compositionPoints = composition(candidate);
			const identityPoints = identity(candidate);
			const fearless = fearlessOf(candidate);
			const sideObjectives = sideObjectivePoints(candidate, ctx.side, ctx.plan);
			// Keeping a lane only costs points, so it adds nothing to the bound.
			const sideBound =
				plan === "secure"
					? securePoints(flexBound, open.metaTop)
					: plan === "counter"
						? open.matchupTop
						: 0;
			return {
				candidate,
				lanes,
				synergy,
				composition: compositionPoints,
				identity: identityPoints,
				fearless,
				sideObjectives,
				flexRoles,
				flexBound,
				bound:
					open.laneTop +
					flexBound +
					sideBound +
					synergy +
					compositionPoints +
					identityPoints +
					fearless +
					sideObjectives,
			};
		};
	};
	return (champion) => {
		let part = known.get(champion);
		if (!part) {
			read ??= compute();
			part = read(champion);
			known.set(champion, part);
		}
		return part;
	};
}
