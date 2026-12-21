import {
	PLAYER_PERSONALITIES,
	type PlayerPersonality,
} from "@rift-legends/contracts";
import { SCALE } from "../math/fixed";
import { roundHalfEven } from "../math/int";

/** Just the personality step of plan 16, before the remaining factors and cap. */
export function retirementByPersonality(
	base: number,
	personality: PlayerPersonality,
	catalog = PLAYER_PERSONALITIES,
) {
	const { retirement } = catalog[personality].effects;
	const basePart = { factor: "base", points: base } as const;
	if (retirement === SCALE) return { value: base, parts: [basePart] };

	const value = roundHalfEven(base * retirement, SCALE);
	const adjustment = {
		factor: "personality",
		personality,
		effect: retirement > SCALE ? "moreLikelyToRetire" : "lessLikelyToRetire",
		points: value - base,
	} as const;
	return { value, parts: [basePart, adjustment] };
}
