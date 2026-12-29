import type { Role } from "@rift-legends/contracts";
import type { PlayerAttribute } from "@rift-legends/contracts/player-attributes";
import { AGE_GROUPS } from "@rift-legends/contracts/player-development";
import {
	LEVEL_STRETCH,
	levelWeight,
} from "@rift-legends/contracts/player-level";
import { SCALE } from "../math/fixed.ts";
import { idiv, max, roundHalfEven } from "../math/int.ts";

// How much a regen's care brings him closer to his hidden potential in a year
// (plan 16, regens, §5; #1691). `developPlayer` adds it to the age curve.
// Starting values, to calibrate in #1696.

/** What makes a regen grow. Only regens have a potential. */
export interface Growth {
	/** The level he can reach. Hidden: no result or fact repeats it (D9). */
	readonly potential: number;
	/** What he played in the season that closed. */
	readonly minutes: keyof typeof MINUTES;
	/** `youthDevelopment` of the coach of his position; without one, the base value. */
	readonly youthDevelopment?: number;
}

/** Hundredths of a point for each attribute that grows. */
export type AttributeGrowth = Readonly<
	Partial<Record<PlayerAttribute, number>>
>;

/** Share of the gap closed in a year, before his ethic, minutes and coach. */
const BASE_RATE = SCALE / 5;
const MINUTES = {
	starter: (SCALE * 5) / 4,
	substitute: SCALE,
	soloQueue: (SCALE * 3) / 4,
} as const;
const YOUTH_SPAN = 200;

/** Up to each effective age, how the growth splits: the mechanics come first. */
const SPLIT = [
	{ through: 18, mechanics: 4, laning: 3, reading: 2, veterancy: 1 },
	{ through: 20, mechanics: 3, laning: 3, reading: 2, veterancy: 2 },
	{ through: 22, mechanics: 2, laning: 2, reading: 3, veterancy: 3 },
	{ through: 24, mechanics: 1, laning: 2, reading: 3, veterancy: 4 },
] as const;

const GROUPS = Object.entries(AGE_GROUPS) as [
	keyof typeof AGE_GROUPS,
	readonly PlayerAttribute[],
][];

/** Share of the gap to his potential that he closes in the year. */
function closingRate(
	{ minutes, youthDevelopment = 0 }: Growth,
	ethicFactor: number,
) {
	const worked = roundHalfEven(BASE_RATE * ethicFactor, SCALE);
	const played = roundHalfEven(worked * MINUTES[minutes], SCALE);
	return roundHalfEven(played * (YOUTH_SPAN + youthDevelopment), YOUTH_SPAN);
}

/**
 * What each attribute would grow, before the ceiling: together they are worth
 * the levels of the gap he closes. Nothing after the effective age of 24.
 */
export function growthOf(
	growth: Growth,
	player: {
		readonly role: Role;
		readonly level: number;
		readonly effectiveAge: number;
		/** Fixed-point factor of his work ethic on a rise. */
		readonly ethicFactor: number;
	},
): AttributeGrowth {
	const split = SPLIT.find(({ through }) => player.effectiveAge <= through);
	if (!split) return {};
	const shares = GROUPS.flatMap(([group, keys]) =>
		keys.map((key) => ({
			key,
			share: split[group],
			weight: levelWeight(player.role, key),
		})),
	);
	// The work ethic weighs on the level but does not grow.
	const weights = shares.reduce(
		(sum, { weight }) => sum + weight,
		levelWeight(player.role, "workEthic"),
	);
	const shared = shares.reduce(
		(sum, { weight, share }) => sum + weight * share,
		0,
	);
	const gap = max(0, growth.potential - player.level);
	const closed = gap * 100 * closingRate(growth, player.ethicFactor);
	return Object.fromEntries(
		shares.map(({ key, share }) => [
			key,
			// The inverse of `levelAfter`, in hundredths.
			roundHalfEven(
				closed * LEVEL_STRETCH.denominator * weights * share,
				SCALE * LEVEL_STRETCH.numerator * shared,
			),
		]),
	);
}

/**
 * The year with as much of `growth` as keeps its level within `potential`; it
 * must fit without any. Each step gives one attribute a little more, so no step
 * skips a level and the year ends right at the potential.
 */
export function withinPotential<Year extends { readonly level: number }>(
	potential: number,
	growth: AttributeGrowth,
	yearWith: (growth: AttributeGrowth) => Year,
): Year {
	const full = yearWith(growth);
	if (full.level <= potential) return full;
	const entries = Object.entries(growth);
	const upTo = (step: number) =>
		yearWith(
			Object.fromEntries(
				entries.map(([key, value], index) => [
					key,
					idiv(value * idiv(step + index, entries.length), SCALE),
				]),
			),
		);
	let fits = 0;
	let passes = SCALE * entries.length;
	while (passes - fits > 1) {
		const middle = idiv(fits + passes, 2);
		if (upTo(middle).level <= potential) fits = middle;
		else passes = middle;
	}
	return upTo(fits);
}
