import {
	LEVEL_STRETCH,
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
	type Role,
} from "@rift-legends/contracts";
import { levelWeight } from "@rift-legends/contracts/player-level";
import { clamp, roundHalfEven } from "../math/int";

type Attributes = Readonly<Record<PlayerAttribute, number>>;

/**
 * The level moves by the weighted mean of the visible changes, stretched like
 * the pipeline's (plan 16, §4). It is not computed afresh: the pipeline's
 * level has a career term the core does not know.
 */
export function levelAfter(
	role: Role,
	level: number,
	before: Attributes,
	after: Attributes,
): number {
	let total = 0;
	let weights = 0;
	for (const key of PLAYER_ATTRIBUTES) {
		const weight = levelWeight(role, key);
		total += weight * (after[key] - before[key]);
		weights += weight;
	}
	const change = roundHalfEven(
		total * LEVEL_STRETCH.numerator,
		weights * LEVEL_STRETCH.denominator,
	);
	return clamp(level + change, 0, 100);
}
