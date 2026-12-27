import type { Side } from "@rift-legends/contracts";
import pros from "../../content/real/pro-barons.json";
import leads from "../../content/real/pro-leads.json";
import { div, type Fixed, min, mul, SCALE } from "../../math";
import { clamp, idiv, roundHalfEven } from "../../math/int";
import { type MatchState, other } from "../state";
import { relativeLead } from "./gold";

// What the gold does to a baron: how often a side goes for it after picking off
// a rival, how much it tells who takes a later one (#2069, `pro-barons.json`)
// and how often the winner of a fight goes for the first one (#2073,
// `pro-leads.json`).

/** Whether the baron that is up is the first of the game or a later one: the pros treat them apart. */
export const baronOrder = (state: MatchState) =>
	state.blue.barons + state.red.barons === 0 ? "first" : "later";

/**
 * What the simulation gets of each slope that is put in, per 10,000: the lead
 * is measured at the last five-minute mark, as the pros', and not when they go.
 *
 * Counted in 16,000 games of the real pool (seeds 300,000 to 315,999), as
 * `pros.gold.picked`: 0.111 ± 0.004 and 0.049 ± 0.004 of the 0.130 and 0.043 of
 * log rate that the pros' factors are for each 1 %.
 */
export const PICK_SLOPE_GOT = { first: 8575, later: 11_439 } as const;

/** Points of 1 % past which more gold changes nothing: the pros' picks are within 25. */
const FAR = 40;

/**
 * As `PICK_SLOPE_GOT`, of the slope put in the choice of who won a fight.
 *
 * The line through none and 0.74 of the pros' in the 8,000 games of `RATE_GOT`:
 * 0.024 and 0.055 ± 0.005 of log odds for each 1 %, for the richer side also
 * leaves more players up. The pros' is 0.065 ± 0.012, and with this one the next
 * 8,000 games measure 0.071.
 */
export const FIGHT_SLOPE_GOT = 10_170;

/** The lead of `side` in points of 1 % of the gold of both, as many as it takes to get the pros' slope. */
function leadPoints(state: MatchState, side: Side, got: number) {
	const lead = relativeLead(
		state[side].paid,
		state[other(side)].paid,
		state.context.rules,
	);
	return clamp(roundHalfEven(lead * SCALE, 100 * got), -FAR, FAR);
}

/** Whether its gold makes `side`, which picked off a rival, go for the baron more often. */
export const goldInvites = (state: MatchState, side: Side) =>
	leadPoints(state, side, PICK_SLOPE_GOT[baronOrder(state)]) > 0;

/** `level` with as many times `perPercentBp` as `points`, or that many less if they are negative. */
function scaled(level: Fixed, points: number, perPercentBp: number) {
	const step = points < 0 ? div : mul;
	let odds = level;
	for (let i = points < 0 ? -points : points; i > 0; i--)
		odds = step(odds, perPercentBp as Fixed);
	return odds;
}

/**
 * `chance`, per 10,000, of the baron after `side` picks off a rival, by the gold
 * it is ahead: the pros' rate with level gold, 1.14 times as much for each 1 %
 * ahead with the first one and 1.04 with a later one, and as much less behind.
 */
export function byPickersGold(state: MatchState, side: Side, chance: number) {
	const order = baronOrder(state);
	const { levelBp, perPercentBp } = pros.gold.picked[order];
	const points = leadPoints(state, side, PICK_SLOPE_GOT[order]);
	const level = mul(chance as Fixed, levelBp as Fixed);
	return min(SCALE, scaled(level, points, perPercentBp));
}

/** Whether its gold makes `side`, which won a fight, go for the first baron more often (#2073). */
export const goldInvitesWinner = (state: MatchState, side: Side) =>
	leadPoints(state, side, FIGHT_SLOPE_GOT) > 0;

/**
 * The `share`, per 10,000, of the fights won by `side` after which the pros
 * take the first baron, by the gold it is ahead (#2073): their odds with level
 * gold, 1.07 times as much for each 1 % ahead and as much less behind.
 */
export function byWinnersGold(state: MatchState, side: Side, share: number) {
	if (share >= SCALE) return share;
	const { levelBp, perPercentBp } = leads.baronAfterFight;
	const odds = div(share as Fixed, (SCALE - share) as Fixed);
	const level = mul(odds, levelBp as Fixed);
	const points = leadPoints(state, side, FIGHT_SLOPE_GOT);
	const mine = scaled(level, points, perPercentBp);
	return idiv(mine * SCALE, SCALE + mine);
}

/**
 * The slope of who takes a quiet later baron by the gold, as `pros.gold.quiet`:
 * `rest` whatever the gold weighs there, for the richer side is also the better
 * one, and `gold` more for each time the weight of any other objective.
 *
 * The line through what twice and three times that weight give in the games of
 * `PICK_SLOPE_GOT`: 0.289 ± 0.010 and 0.329 ± 0.011 for each 1 %. It holds past
 * them: with the weight below it measures 0.363 ± 0.012, and the pros' is 0.387
 * ± 0.040.
 */
const LATER_SLOPE = { rest: 2100, gold: 396 } as const;

/** How much more than in any other objective the gold weighs in the contest of a later baron, per 10,000. */
export const LATER_GOLD = idiv(
	(pros.gold.quiet.later - LATER_SLOPE.rest) * SCALE,
	LATER_SLOPE.gold,
);
