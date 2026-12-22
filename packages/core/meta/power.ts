import type { AiContent, Role } from "@rift-legends/contracts";
import { TIER_QUOTAS, type Tier, type TierCounts, tiersOf } from "./tiers";

// The true power of the champions (plan 18, layer 1). Patch 0 is the content:
// its power gives back exactly the content's tiers (M1).

type Champions = AiContent["champions"];
export type ByRole<T> = Readonly<Record<Role, ReadonlyMap<string, T>>>;

/** The meta of a career. No view shows its power (plan 18, decision 6). */
export interface MetaState {
	/** Patches since the career started. */
	readonly patch: number;
	/**
	 * Fixed point, 0 to 10,000, of each champion in each of its roles. A patch
	 * deals the powers of patch 0 again by place (`reorder`).
	 */
	readonly power: ByRole<number>;
	/**
	 * The last patch that changed each champion in each role; one it leaves out
	 * has not changed since the career started. A place or a tier that moves
	 * because another champion passed is not a change.
	 */
	readonly lastChange?: ByRole<number> | undefined;
}

export const byRole = <T>(of: (role: Role) => T): Record<Role, T> => ({
	top: of("top"),
	jungle: of("jungle"),
	mid: of("mid"),
	bot: of("bot"),
	support: of("support"),
});

/** The champions of `role` with their position in it. */
const positionsIn = (champions: Champions, role: Role) =>
	champions.flatMap(({ id, positions }) =>
		positions
			.filter((position) => position.role === role)
			.map(({ tier, power }) => ({ id, tier, power })),
	);
type Positions = ReturnType<typeof positionsIn>;

/**
 * How many champions the content has in each tier of a role. The real content
 * follows the quotas; the fictional one, written by hand, does not, and keeps
 * its own distribution.
 */
const countsIn = (positions: Positions): TierCounts =>
	TIER_QUOTAS.map(([tier]) => [
		tier,
		positions.filter((position) => position.tier === tier).length,
	]);

/** `countsIn` a role of the content. */
export const tierCountsIn = (champions: Champions, role: Role): TierCounts =>
	countsIn(positionsIn(champions, role));

/** Power of a tier without a published one: the centre of its quota. */
const TIER_CENTRES = tierCentres();

function tierCentres(): ReadonlyMap<Tier, number> {
	let better = 0;
	return new Map(
		TIER_QUOTAS.map(([tier, share]) => {
			const centre = 10_000 - 100 * better - 50 * share;
			better += share;
			return [tier, centre];
		}),
	);
}

/**
 * The power of a role in patch 0: the published one (#992) if it gives the
 * content's tiers, or the centre of each tier: the fictional content and the
 * careers saved before it have none.
 */
function initialPower(positions: Positions): ReadonlyMap<string, number> {
	const published = new Map(
		positions.flatMap(({ id, power }) =>
			power === undefined ? [] : [[id, power] as const],
		),
	);
	if (published.size === positions.length) {
		const tiers = tiersOf(published, countsIn(positions));
		if (positions.every(({ id, tier }) => tiers.get(id) === tier))
			return published;
	}
	return new Map(
		positions.map(({ id, tier }) => [id, TIER_CENTRES.get(tier) ?? 0]),
	);
}

/** The meta a career starts with: its content copy's. */
export const patchZero = (champions: Champions): MetaState => ({
	patch: 0,
	power: byRole((role) => initialPower(positionsIn(champions, role))),
});

/** The tiers of each role by a score, true or read, in the content's slots. */
export const tiersByRole = (
	score: ByRole<number>,
	champions: Champions,
): ByRole<Tier> =>
	byRole((role) => tiersOf(score[role], tierCountsIn(champions, role)));

/**
 * The true tiers of a patch, by role. A patch moves champions between tiers;
 * how many each tier has is the content's (M3).
 */
export const metaTiers = (
	{ power }: MetaState,
	champions: Champions,
): ByRole<Tier> => tiersByRole(power, champions);
