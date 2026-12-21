import { max, min, SCALE } from "../math";
import { idiv } from "../math/int";
import { REBUILT_HEALTH } from "./map-state";

/**
 * The towers of patch 26.01 (plan 38, #1115; wiki "Turret"): how much damage
 * each one takes, so how long its siege lasts.
 *
 * Tier 1 is the outer tower, 2 the inner, 3 the inhibitor tower and 4 a
 * nexus tower. Resistances count half armor and half magic resistance: half
 * the damage of a game is of each kind.
 */
export type Tier = 1 | 2 | 3 | 4;

const HEALTH: Record<Tier, number> = {
	1: 9000,
	2: 5000,
	3: 4750,
	4: 3500,
};

/** Armor and magic resistance of every tower, added up. */
const BASE_RESISTANCE = 60 + 60;
/**
 * Bulwark, on the street towers: a stack at 90, 75, 55 and 30 % of health,
 * each worth 30 armor and 30 magic resistance (30 to 50 by the rivals near;
 * the least is used).
 */
const BULWARK_RESISTANCE = 4 * (30 + 30);
/** The outer tower loses 10 armor and 15 magic resistance a minute from 11:00 to 15:00. */
const DECAY_FROM = 11 * 60;
const DECAY_MINUTES = 4;
const DECAY_PER_MINUTE = 10 + 15;

/**
 * The health a tower of `tier` is worth at second `at` of the game against
 * mixed damage, in points (E1): its health times one plus its resistance
 * over 100, with the decay of the outer tower and Bulwark. A `rebuilt`
 * nexus tower is back with 40 % of it.
 */
export function effectiveHealth(tier: Tier, at: number, rebuilt = false) {
	const decayed =
		tier === 1
			? DECAY_PER_MINUTE * min(DECAY_MINUTES, max(0, idiv(at - DECAY_FROM, 60)))
			: 0;
	const resistance =
		BASE_RESISTANCE + (tier === 4 ? 0 : BULWARK_RESISTANCE) - decayed;
	const health = idiv(HEALTH[tier] * (200 + resistance), 200);
	return rebuilt ? idiv(health * REBUILT_HEALTH, 100) : health;
}

/** Chance, per 10,000, that a won push without buffs takes an inner tower. */
export const TAKE = 1800;
/** The tier a push's chance is scaled from: the inner tower. */
const REFERENCE_TIER = 2;

/**
 * Chance, per 10,000, that a won push with `chance` of an inner tower takes
 * the one of `tier` at second `at`: with the inverse of its effective
 * health (E5), and never over 10,000.
 */
export function towerChance(
	chance: number,
	tier: Tier,
	at: number,
	rebuilt = false,
) {
	const reference = effectiveHealth(REFERENCE_TIER, at);
	return min(
		SCALE,
		idiv(chance * reference, effectiveHealth(tier, at, rebuilt)),
	);
}

/** The health of a nexus tower that stands: the one `rules.conversion.cost.tower` is for. */
const REFERENCE = effectiveHealth(4, 0);
/**
 * Champions deal more damage each minute with levels and items and the towers
 * do not get tougher: the siege seconds are those of this minute of the game
 * and shrink as it goes (decision 3 of plan 38). A balance constant.
 */
export const SIEGE_MINUTE = 8;

/** Minute of the game `at` is in, from 1. */
const minuteOf = (at: number) => max(1, idiv(at, 60));

/**
 * Seconds a siege of effective `health` takes at second `at` of the game
 * (E2), with `base` the seconds of a nexus tower at minute `SIEGE_MINUTE`,
 * rounded down and never under 1.
 */
export function siegeSeconds(base: number, health: number, at: number) {
	return max(1, idiv(base * health * SIEGE_MINUTE, REFERENCE * minuteOf(at)));
}

/**
 * Seconds an inhibitor or the nexus takes at `at`: its `base` seconds, which
 * also shrink with the minute.
 */
export function structureSeconds(base: number, at: number) {
	return max(1, idiv(base * SIEGE_MINUTE, minuteOf(at)));
}
