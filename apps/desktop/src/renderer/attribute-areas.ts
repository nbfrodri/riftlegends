import type { PlayerAttribute } from "@rift-legends/contracts";

// The 25 attributes by area, five each, in the order of plan 34.
// The player card, its area averages and the radar (#858) all read this list,
// so an attribute added to an area shows up in all three.

export const ATTRIBUTE_AREAS = [
	["lane", ["lanes", "farming", "waves", "lanePressure", "matchupKnowledge"]],
	["map", ["macro", "roaming", "vision", "anticipation", "objectiveControl"]],
	[
		"fight",
		["teamfight", "mechanics", "positioning", "aggression", "skirmishing"],
	],
	["mental", ["composure", "resilience", "experience", "consistency", "focus"]],
	[
		"team",
		["shotcalling", "communication", "versatility", "workEthic", "teamwork"],
	],
] as const satisfies readonly (readonly [string, readonly PlayerAttribute[]])[];

export type AttributeArea = (typeof ATTRIBUTE_AREAS)[number][0];

type Attributes = Readonly<Record<PlayerAttribute, number>>;

/**
 * The mean of whole numbers as a whole number, rounded half up in integer
 * arithmetic: floor((2 * sum + n) / (2 * n)).
 */
export function areaAverage(
	attributes: Attributes,
	keys: readonly PlayerAttribute[],
): number {
	const sum = keys.reduce((total, key) => total + attributes[key], 0);
	return Math.floor((2 * sum + keys.length) / (2 * keys.length));
}

/** One average per area, in the order of the card. */
export function areaAverages(
	attributes: Attributes,
): { area: AttributeArea; value: number }[] {
	return ATTRIBUTE_AREAS.map(([area, keys]) => ({
		area,
		value: areaAverage(attributes, keys),
	}));
}
