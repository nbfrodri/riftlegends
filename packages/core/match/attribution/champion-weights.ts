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

/** The plays the mobility weighs in. */
export type MobilityPlay = "gank" | "dive";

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

const MOBILITY = Object.fromEntries(
	(["gank", "dive"] as const).map((play) => [
		play,
		Object.fromEntries(
			Object.entries(mobility.picks).map(([role, picks]) => [
				role,
				groupWeights(picks, mobility[play]),
			]),
		),
	]),
) as Record<MobilityPlay, Partial<Record<Role, readonly [number, number]>>>;

const MELEE_SUPPORT = meleeDrawWeights(melee.picks, melee.fight);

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
 * Weight, per 10,000, of a player in `role` to be drawn among who dies in a
 * fight: higher for a melee support, so that he dies the pros' ratio more
 * often per pick (`fight-draw.ts`). The other roles, where the pros show no
 * difference, keep 10,000.
 */
export function meleeWeight(role: Role, isMelee: boolean): number {
	if (role !== "support") return ONE;
	return MELEE_SUPPORT[isMelee ? 1 : 0];
}

/** `weights` of `roles` of `side` in a fight's draw of who dies, each by its range. */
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
 * Weight, per 10,000, of a lane to hold a `play`'s death: the mean weight of
 * `laners` (side and role) by their champions' mobility; 0 without any.
 */
export function laneMobility(
	state: MatchState,
	play: MobilityPlay,
	laners: readonly (readonly [Side, Role])[],
): number {
	if (laners.length === 0) return 0;
	const total = laners.reduce(
		(sum, [side, role]) =>
			sum + mobilityWeight(play, role, state.context[side].mobility[role]),
		0,
	);
	return idiv(total, laners.length);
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
 * The mark of a fight where the melee support of `side`, which lost it,
 * died: a cause of no points in the breakdown, as the ace.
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
export function marked<T extends { causes: readonly MatchCause[] }>(
	result: T,
	marks: readonly MatchCause[],
): T {
	return marks.length > 0
		? { ...result, causes: [...result.causes, ...marks] }
		: result;
}
