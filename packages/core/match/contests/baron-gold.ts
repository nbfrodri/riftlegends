import type { Side } from "@rift-legends/contracts";
import pros from "../../content/real/pro-barons.json";
import leads from "../../content/real/pro-leads.json";
import { SCALE } from "../../math";
import { clamp, idiv, roundHalfEven } from "../../math/int";
import { type MatchState, other } from "../state";
import { relativeLead } from "./gold";
import { shareScaled } from "./odds";

// What the gold does to a baron: how often a side goes for it after picking off
// a rival, how much it tells who takes a later one (#2069) and how often the
// winner of a fight goes for the first one (#2073): `pro-leads.json`, but the
// second, of `pro-barons.json`.

/** Whether the baron that is up is the first of the game or a later one: the pros treat them apart. */
export const baronOrder = (state: MatchState) =>
	state.blue.barons + state.red.barons === 0 ? "first" : "later";

/** Points of 1 % past which more gold changes nothing: the pros' picks are within 25. */
const FAR = 40;

/**
 * What the simulation gets of the slope put in the choice of who won a fight,
 * per 10,000.
 *
 * The line through none and 0.74 of the pros' in the 8,000 games of `RATE_GOT`:
 * 0.024 and 0.055 ± 0.005 of log odds for each 1 %, for the richer side also
 * leaves more players up. The pros' is 0.065 ± 0.012, and with this one the next
 * 8,000 games measure 0.071.
 */
const FIGHT_SLOPE_GOT = 10_170;

type Golds = Readonly<Record<Side, readonly number[]>>;

/** The lead of `side` with `golds` in points of 1 % of the gold of both, as many as it takes to get the pros' slope. */
function leadPoints(
	{ context }: MatchState,
	golds: Golds,
	side: Side,
	got = SCALE,
) {
	const lead = relativeLead(golds[side], golds[other(side)], context.rules);
	return clamp(roundHalfEven(lead * SCALE, 100 * got), -FAR, FAR);
}

/** The gold of both sides now. */
const goldNow = ({ blue, red }: MatchState): Golds => ({
	blue: blue.paid,
	red: red.paid,
});

/** Whether its gold makes `side`, which picked off a rival, go for the baron more often. */
export const goldInvites = (state: MatchState, side: Side) =>
	leadPoints(state, state.goldMark, side) > 0;

/**
 * The `share`, per 10,000, of the lone kills of `side` after which the pros
 * take the baron, by the gold it is ahead (#2069, #2073): their odds with level
 * gold, 1.20 times as much for each 1 % ahead with the first one and 1.14 with a
 * later one, and as much less behind. The gold is that of the last five-minute
 * mark, as theirs was counted: with that of now, the kill itself and what led
 * to it would count, and theirs leaves them out (#1301).
 */
export function byPickersGold(state: MatchState, side: Side, share: number) {
	const order = baronOrder(state);
	const { levelBp, perPercentBp } = leads.baronAfterPick.gold[order];
	const points = leadPoints(state, state.goldMark, side);
	return shareScaled(share, points, perPercentBp, levelBp);
}

/** Whether its gold makes `side`, which won a fight, go for the first baron more often (#2073). */
export const goldInvitesWinner = (state: MatchState, side: Side) =>
	leadPoints(state, goldNow(state), side, FIGHT_SLOPE_GOT) > 0;

/**
 * The `share`, per 10,000, of the fights won by `side` after which the pros
 * take the first baron, by the gold it is ahead (#2073): their odds with level
 * gold, 1.07 times as much for each 1 % ahead and as much less behind.
 */
export function byWinnersGold(state: MatchState, side: Side, share: number) {
	const { levelBp, perPercentBp } = leads.baronAfterFight;
	const points = leadPoints(state, goldNow(state), side, FIGHT_SLOPE_GOT);
	return shareScaled(share, points, perPercentBp, levelBp);
}

/**
 * The slope of who takes a quiet later baron by the gold, as `pros.gold.quiet`:
 * `rest` whatever the gold weighs there, for the richer side is also the better
 * one, and `gold` more for each time the weight of any other objective.
 *
 * The line through what twice and three times that weight give in 16,000
 * games of the real pool (seeds 300,000 to 315,999): 0.289 ± 0.010 and 0.329 ± 0.011 for each 1 %. It holds past
 * them: with the weight below it measures 0.363 ± 0.012, and the pros' is 0.387
 * ± 0.040.
 */
const LATER_SLOPE = { rest: 2100, gold: 396 } as const;

/** How much more than in any other objective the gold weighs in the contest of a later baron, per 10,000. */
export const LATER_GOLD = idiv(
	(pros.gold.quiet.later - LATER_SLOPE.rest) * SCALE,
	LATER_SLOPE.gold,
);
