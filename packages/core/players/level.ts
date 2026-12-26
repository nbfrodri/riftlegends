import type { Role } from "@rift-legends/contracts";
import {
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
} from "@rift-legends/contracts/player-attributes";
import {
	LEVEL_STRETCH,
	levelWeight,
} from "@rift-legends/contracts/player-level";
import { clamp, roundHalfEven } from "../math/int.ts";

export type Attributes = Readonly<Record<PlayerAttribute, number>>;

/** The attributes added up with the weights of a position, and those weights. */
export function weightedAttributes(role: Role, attributes: Attributes) {
	let total = 0;
	let weights = 0;
	for (const key of PLAYER_ATTRIBUTES) {
		const weight = levelWeight(role, key);
		total += weight * attributes[key];
		weights += weight;
	}
	return { total, weights };
}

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
	const { total, weights } = weightedAttributes(role, after);
	const change = roundHalfEven(
		(total - weightedAttributes(role, before).total) * LEVEL_STRETCH.numerator,
		weights * LEVEL_STRETCH.denominator,
	);
	return clamp(level + change, 0, 100);
}
