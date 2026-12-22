import { SCALE } from "../math/fixed";
import { roundHalfEven } from "../math/int";
import { type TierCounts, tiersOf } from "./tiers";

/**
 * The power of a role in tier steps (plan 18, §4): the unit of the regional
 * bias and of the staff error, where 10,000 is one tier anywhere. Each tier is
 * a step, and its champions spread evenly below its top, in order of power, as
 * the pipeline places them to measure the regional biases; those of equal
 * power share the mean of their places, so an id never reads better. The best S+
 * is at 60,000 and every D within (0, 10,000]. Only the order counts, since
 * the power is presence and its gaps are not worth the same in every tier.
 */
export function tierSteps(
	power: ReadonlyMap<string, number>,
	counts: TierCounts,
): ReadonlyMap<string, number> {
	const ranking = [...tiersOf(power, counts).keys()];
	let taken = 0;
	return new Map(
		counts.flatMap(([, champions], index) => {
			const top = (counts.length - index) * SCALE;
			const tier = ranking.slice(taken, taken + champions);
			taken += champions;
			const powers = tier.map((id) => power.get(id));
			return tier.map((id, place) => {
				const first = powers.indexOf(powers[place]);
				const last = powers.lastIndexOf(powers[place]);
				const below = roundHalfEven((first + last) * SCALE, 2 * champions);
				return [id, top - below] as const;
			});
		}),
	);
}
