import type { AiContent } from "@rift-legends/contracts";

// The tiers of a role (plan 18, M3; #401): its champions sorted by power and
// shared into slots. The data pipeline uses it under plain node, so this
// module imports nothing at run time.

export type Tier = AiContent["champions"][number]["positions"][number]["tier"];

/** Champions of a role in each tier, from the best tier to the worst. */
export type TierCounts = readonly (readonly [tier: Tier, champions: number])[];

/** Share of each role's champions per tier, in %. */
export const TIER_QUOTAS = [
	["S+", 3],
	["S", 8],
	["A", 17],
	["B", 27],
	["C", 30],
	["D", 15],
] as const satisfies TierCounts;

/** Games under which the numbers of a champion say nothing of its strength. */
export const SMALL_SAMPLE = 8;

/** `percent` of `champions`, rounded half up. */
export function shareOf(champions: number, percent: number): number {
	const hundredths = champions * percent + 50;
	return (hundredths - (hundredths % 100)) / 100;
}

/** The quotas over a role of `champions`: its cumulative cuts are rounded. */
export function tierCounts(champions: number): TierCounts {
	let percent = 0;
	let taken = 0;
	return TIER_QUOTAS.map(([tier, share]) => {
		percent += share;
		const count = shareOf(champions, percent) - taken;
		taken += count;
		return [tier, count];
	});
}

/** The tier of each champion of a role already in order, the best first. */
export function tiersInOrder(
	champions: readonly string[],
	counts: TierCounts,
): Map<string, Tier> {
	const slots = counts.flatMap(([tier, count]) =>
		Array.from({ length: count }, () => tier),
	);
	if (slots.length !== champions.length)
		throw new RangeError(
			`${slots.length} tier slots for ${champions.length} champions`,
		);
	return new Map(slots.map((tier, i) => [champions[i] as string, tier]));
}

/** The tiers of a role: its champions by power, ties by id, in its slots. */
export function tiersOf(
	power: ReadonlyMap<string, number>,
	counts = tierCounts(power.size),
): Map<string, Tier> {
	const order = [...power].sort(
		([a, high], [b, low]) => low - high || (a < b ? -1 : a > b ? 1 : 0),
	);
	return tiersInOrder(
		order.map(([id]) => id),
		counts,
	);
}
