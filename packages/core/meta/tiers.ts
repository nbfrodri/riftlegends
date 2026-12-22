import type { AiContent } from "@rift-legends/contracts";

// The tiers of a role (plan 18, M3; #401): its champions sorted by power and
// shared into slots. The data pipeline uses it under plain node, so this
// module imports nothing at run time.

export type Tier = AiContent["champions"][number]["positions"][number]["tier"];

/** Champions of a role in each tier, from the best tier to the worst. */
type TierCounts = readonly (readonly [tier: Tier, champions: number])[];

/** Share of each role's champions per tier, in %. */
export const TIER_QUOTAS = [
	["S+", 3],
	["S", 8],
	["A", 17],
	["B", 27],
	["C", 30],
	["D", 15],
] as const satisfies TierCounts;

export function tierCounts(_champions: number): TierCounts {
	return [];
}

export function tiersOf(
	_power: ReadonlyMap<string, number>,
	_counts?: TierCounts,
): Map<string, Tier> {
	return new Map();
}
