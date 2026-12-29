import {
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import type { DevelopmentInput, developPlayer } from "./development";

export const flat = (value: number) =>
	Object.fromEntries(PLAYER_ATTRIBUTES.map((key) => [key, value])) as Record<
		PlayerAttribute,
		number
	>;

export const withEthic = (
	attributes: Record<PlayerAttribute, number>,
	ethic: number,
) => ({
	...attributes,
	workEthic: ethic,
});

export function input(
	overrides: Partial<DevelopmentInput> = {},
): DevelopmentInput {
	return {
		role: "mid",
		age: 22,
		peak: 0,
		attributes: withEthic(flat(50), 70),
		remainders: {},
		level: 70,
		trained: 0,
		...overrides,
	};
}

export const attributesArb = fc.record(
	Object.fromEntries(
		PLAYER_ATTRIBUTES.map((key) => [key, fc.integer({ min: 0, max: 100 })]),
	) as Record<PlayerAttribute, fc.Arbitrary<number>>,
);
export const remaindersArb = fc.record(
	Object.fromEntries(
		PLAYER_ATTRIBUTES.map((key) => [key, fc.integer({ min: -99, max: 99 })]),
	) as Record<PlayerAttribute, fc.Arbitrary<number>>,
);
export const roleArb = fc.constantFrom<Role>(...ROLES);
export const peakArb = fc.integer({ min: -2, max: 2 });
export const trainedArb = fc.integer({ min: 0, max: 5000 });

/** The hundredths an attribute moved in the year, whatever they came from. */
export const change = (
	result: ReturnType<typeof developPlayer>,
	key: PlayerAttribute,
) =>
	Object.values(result.causes[key] ?? {}).reduce((sum, part) => sum + part, 0);
