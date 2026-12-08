import type { AiContent } from "@rift-legends/contracts";
import type { Champion } from "../../content/content-index";
import { SCALE } from "../../math/fixed";

type Plans = AiContent["identities"];

const counted = new WeakMap<Plans, WeakMap<Champion, readonly number[]>>();

/** Scores candidates against fixed allies: only plans the allies already reach count. */
export function identityFor(plans: Plans, allies: readonly Champion[]) {
	let byChampion = counted.get(plans);
	if (!byChampion) {
		byChampion = new WeakMap();
		counted.set(plans, byChampion);
	}
	const known = byChampion;
	/** How many archetypes of each plan, in order, the champion has. */
	const matches = (c: Champion) => {
		let counts = known.get(c);
		if (!counts) {
			counts = plans.map(
				(plan) =>
					c.archetypes.filter((a) => plan.archetypes.includes(a)).length,
			);
			known.set(c, counts);
		}
		return counts;
	};
	const reached: number[] = [];
	if (allies.length >= 2) {
		plans.forEach((plan, i) => {
			let count = 0;
			for (const ally of allies) count += matches(ally)[i] as number;
			if (count >= plan.threshold) reached.push(i);
		});
	}
	return (candidate: Champion) => {
		if (reached.length === 0) return 0;
		const counts = matches(candidate);
		let best = 0;
		for (const i of reached) {
			const strength = counts[i] as number;
			if (strength > best) best = strength;
		}
		return best * 2 * SCALE;
	};
}
