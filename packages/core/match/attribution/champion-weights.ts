import type { Role, Side } from "@rift-legends/contracts";
import pro from "../../content/real/pro-champions.json";
import { idiv } from "../../math/int";
import type { MatchCause } from "../cause-keys";
import type { MatchState } from "../state";
import { meleeDrawWeights } from "./fight-draw";

// Who dies by his champion (#1548, user 14-12), from the pros' deaths per
// pick (`pro-champions.json`): a laner of mobility 7-10 dies less often than
// one of 0-6 in the ganks and under his own tower; a melee support more often
// than a ranged one in the fights. Each is a weight, per 10,000, of who dies
// among those who can, or of a kill being under his tower: over the pros'
// picks of a role it keeps the role's total, and only who of it dies moves.
// A death under the tower in a gank already weighs in the gank, so the tower
// weight is the pros' for the other deaths under the tower (user, 15-12).

/** The plays the mobility weighs in: the ganks, and the other deaths under the own tower. */
export type MobilityPlay = "gank" | "tower";

const ONE = 10_000;
const { mobility, melee } = pro;

/** The first mobility of a mobile champion: 4-6 die as 0-3 (#1548). */
export const MOBILE_FROM = mobility.from;

/**
 * The weights of the two groups of a role, per 10,000: the reference one,
 * then the one that dies `ratio` times as often per pick, with the mean over
 * the pros' `picks` of both at 10,000.
 */
function groupWeights([reference, compared]: readonly number[], ratio: number) {
	const picks = (reference ?? 0) + (compared ?? 0);
	const mean = idiv((reference ?? 0) * ONE + (compared ?? 0) * ratio, picks);
	return [idiv(ONE * ONE, mean), idiv(ratio * ONE, mean)] as const;
}

/** The pros' ratio of each play. */
const RATIOS: Readonly<Record<MobilityPlay, number>> = {
	gank: mobility.gank,
	tower: mobility.towerOther,
};

const MOBILITY = Object.fromEntries(
	(["gank", "tower"] as const).map((play) => [
		play,
		Object.fromEntries(
			Object.entries(mobility.picks).map(([role, picks]) => [
				role,
				groupWeights(picks, RATIOS[play]),
			]),
		),
	]),
) as Record<MobilityPlay, Partial<Record<Role, readonly [number, number]>>>;

/** How much the gank rate goes up, per 10,000, so that `gankGoesOn` never passes 10,000. */
export const GANK_BOOST = Object.values(MOBILITY.gank)
	.flatMap((weights) => weights ?? [])
	.reduce((most, weight) => (weight > most ? weight : most), ONE);

const TOWER_WEIGHTS = Object.values(MOBILITY.tower).flatMap((w) => w ?? []);
/** The largest and the smallest tower weight of any laner, per 10,000. */
export const TOWER_MOST = TOWER_WEIGHTS.reduce((a, w) => (w > a ? w : a), ONE);
export const TOWER_LEAST = TOWER_WEIGHTS.reduce((a, w) => (w < a ? w : a), ONE);

/**
 * How many times as often as a ranged support a melee one dies in the draw of
 * a fight, per 10,000. The pros' ratio (`melee.fight`, 1.381) is of the whole
 * moment, and 11 % of a support's deaths in one are not of a fight: 6 % hunts
 * and chases, 5 % ganks, roams, lanes, invades and dives. In those a melee one
 * dies 0.98 times as often (seeds 12,000 to 27,999, plan 08, #1869):
 * (1.381 − 0.11 × 0.98) / 0.89. Set from what a game plays, not from K73.
 */
const FIGHT_DRAW_RATIO = 14_300;
const MELEE_SUPPORT = meleeDrawWeights(melee.picks, FIGHT_DRAW_RATIO);

/**
 * Weight, per 10,000, of a laner in `role` whose champion has `mobility` to
 * be who dies in a `play`: lower from the pros' cut (7). The jungler, whom
 * the pros' ratio does not cover, keeps 10,000.
 */
export function mobilityWeight(
	play: MobilityPlay,
	role: Role,
	mobile: number,
): number {
	const weights = MOBILITY[play][role];
	if (!weights) return ONE;
	return weights[mobile >= MOBILE_FROM ? 1 : 0];
}

/**
 * Chance, per 10,000, that a gank drawn on `victim` of `side` goes on: his
 * gank weight over `GANK_BOOST`, so that his champion alone moves how often he
 * dies in one, at the pros' ratio (#1577). With nobody to kill, the plain rate.
 */
export function gankGoesOn(
	state: MatchState,
	side: Side,
	victim: Role | undefined,
): number {
	const weight =
		victim === undefined
			? ONE
			: mobilityWeight("gank", victim, state.context[side].mobility[victim]);
	return idiv(weight * ONE, GANK_BOOST);
}

/**
 * Weight, per 10,000, of a player in `role` to be drawn among who dies in a
 * fight or a hunt: higher for a melee support, so that he dies the pros' ratio
 * more often per pick (`fight-draw.ts`). The other roles, where the pros show no
 * difference, keep 10,000.
 */
export function meleeWeight(role: Role, isMelee: boolean): number {
	if (role !== "support") return ONE;
	return MELEE_SUPPORT[isMelee ? 1 : 0];
}

/** `weights` of `roles` of `side` in the draw of who dies, each by its range. */
export function meleeWeighted(
	state: MatchState,
	side: Side,
	roles: readonly Role[],
	weights: readonly number[],
): number[] {
	const { melee: ranges } = state.context[side];
	return roles.map(
		(role, i) => (weights[i] ?? 0) * meleeWeight(role, ranges[role]),
	);
}

/**
 * Weight, per 10,000, of `roles` of `side`, all dead in one play, being under
 * their tower: the product of their tower weights, so that each laner's
 * deaths under it per pick keep the pros' ratio whoever falls with him, and
 * over the pros' picks the total stays (#1548, user 15-12).
 */
export function towerWeight(
	state: MatchState,
	side: Side,
	roles: readonly Role[],
): number {
	const { mobility: own } = state.context[side];
	return roles.reduce(
		(product, role) =>
			idiv(product * mobilityWeight("tower", role, own[role]), ONE),
		ONE,
	);
}

/**
 * The mark of a gank or dive kill whose victim, a laner of `side`, had a
 * champion of low mobility (0-6): a cause of no points in the breakdown, as
 * the ace, since it moved who died and not who won.
 */
export function lowMobility(
	state: MatchState,
	side: Side,
	victim: Role | undefined,
): MatchCause[] {
	if (victim === undefined || victim === "jungle") return [];
	return state.context[side].mobility[victim] < MOBILE_FROM
		? [{ key: "mobility", points: 0 }]
		: [];
}

/**
 * The mark of a fight or hunt where the melee support of `side`, which lost
 * it, died: a cause of no points in the breakdown, as the ace.
 */
export function meleeSupport(
	state: MatchState,
	side: Side,
	victims: readonly Role[],
): MatchCause[] {
	return victims.includes("support") && state.context[side].melee.support
		? [{ key: "melee", points: 0 }]
		: [];
}

/**
 * An outcome with `marks` after its causes: causes of no points that say
 * what moved who died, not who won (#1548), as the ace.
 */
export function withMarks<T extends { causes: readonly MatchCause[] }>(
	result: T,
	marks: readonly MatchCause[],
): T {
	return marks.length > 0
		? { ...result, causes: [...result.causes, ...marks] }
		: result;
}
