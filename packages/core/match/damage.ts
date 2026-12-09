import { ROLES, type Role } from "@rift-legends/contracts";
import { clamp, roundHalfEven } from "../math/int";
import { type ChampionKind, damageShareOf } from "./champion-kind";
import { split } from "./economy";

/**
 * Damage dealt to champions by role, per 10,000 (plan 08 table, Leaguepedia):
 * the base of the team split, before the kind, the length and the
 * performance of each player.
 */
export const DAMAGE_SHARE: Record<Role, number> = {
	top: 2256,
	jungle: 1672,
	mid: 2470,
	bot: 2812,
	support: 790,
};

/**
 * How each role's pro damage share moves per 10 minutes of game, per 10,000
 * (plan 08, #326): the ADC scales and the rest give way.
 */
const PER_10_MINUTES: Record<Role, number> = {
	top: -137,
	jungle: -51,
	mid: -38,
	bot: 320,
	support: -95,
};
/** The pro mean length and its P5 and P95, in seconds: the slope holds there. */
const MEAN_SECONDS = 1959;
const SHORTEST = 1501;
const LONGEST = 2553;
const TEN_MINUTES = 600;

/**
 * Damage weight of each role, in `ROLES` order and per 10,000: the pro share
 * of its champion's kind, moved by how long the game lasted as the pros'
 * share of its role moves (plan 08, #326).
 */
export function damageWeights(
	kinds: Readonly<Record<Role, ChampionKind | null>>,
	seconds: number,
): number[] {
	const from = clamp(seconds, SHORTEST, LONGEST) - MEAN_SECONDS;
	return ROLES.map((role) => {
		const base = DAMAGE_SHARE[role] * TEN_MINUTES;
		return roundHalfEven(
			damageShareOf(role, kinds[role]) * (base + PER_10_MINUTES[role] * from),
			base,
		);
	});
}

/** Parts of the damage split that follow the role and the performance (of 10). */
const ROLE_PART = 9;
const PERFORMANCE_PART = 1;

/**
 * Splits the team's damage: 90 % by `weights` (see `damageWeights`) and 10 %
 * by what each player did (kills, assists, fights, farm), so a carry that
 * snowballs deals more and the sum stays the team's damage.
 */
export function splitDamage(
	own: readonly number[],
	weights: readonly number[],
): number[] {
	const team = own.reduce((a, b) => a + b, 0);
	const total = weights.reduce((a, b) => a + b, 0);
	return split(
		team,
		own.map(
			(mine, i) =>
				ROLE_PART * (weights[i] as number) * team +
				PERFORMANCE_PART * total * mine,
		),
	);
}
