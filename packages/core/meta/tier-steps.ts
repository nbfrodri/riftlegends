import { SCALE } from "../math/fixed";
import { roundHalfEven } from "../math/int";
import { type TierCounts, tiersOf } from "./tiers";

/**
 * The power of a role in tier steps (plan 18, §4): the unit of the regional
 * bias and of the staff error, where 10,000 is one tier anywhere. Each tier is
 * a step, and its champions spread evenly below its top, in order of power:
 * the same places the pipeline measures the regional biases with. The best S+
 * is at 60,000 and every D within (0, 10,000]. Only the order counts, since
 * the power is presence and its gaps are not worth the same in every tier.
 */
export function tierSteps(
	power: ReadonlyMap<string, number>,
	counts: TierCounts,
): ReadonlyMap<string, number> {
	const ranking = [...tiersOf(power, counts).keys()];
	const steps = counts.flatMap(([, champions], index) => {
		const top = (counts.length - index) * SCALE;
		return Array.from(
			{ length: champions },
			(_, place) => top - roundHalfEven(place * SCALE, champions),
		);
	});
	return new Map(ranking.map((id, i) => [id, steps[i] as number]));
}
