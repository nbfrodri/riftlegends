import siege from "../../content/real/pro-base.json";
import plays from "../../content/real/pro-plays.json";
import towers from "../../content/real/pro-towers.json";
import { max, min } from "../../math";
import { idiv } from "../../math/int";
import { gameSecond } from "../player-state";
import { LANES } from "../state";

// How often a side goes for each structure of a siege in a minute, from the
// pros' timelines. `reach` draws them.

const SCALE = 10_000;
/** The tier of the base turret, the one before the inhibitor. */
export const BASE_TIER = 3;

/** Something the pros did and the seconds, or the times, they could. */
type Counts = readonly number[];

/**
 * Chance, per 10,000, of a draw that gives what the pros did: their share of
 * `counts`, over what the simulation gets of each draw (`got`, per 10,000).
 * A draw is not a take: its push may be lost, and other plays of the minute
 * take some without it. `got` is the rate the simulation takes at over the
 * chance of the draw, never set to a band. It was measured on a prototype of
 * #1951 and counted again on the build, in 4,000 games of the real pool out of
 * the calibration blocks (seeds 12,000 to 15,999), as the pros' are
 * (`tools/data-pipeline/timeline-base-sieges.ts`): the four that were more than
 * two standard errors from that count took it, once. The counts beside each
 * constant are those; `after` is a third count, with the four in place.
 */
export const drawFor = ([taken = 0, of = 1]: Counts, got = SCALE) =>
	min(SCALE, idiv(taken * SCALE * SCALE, of * got));

/** As `drawFor`, once a minute for something counted by second. */
export const minuteDrawFor = ([taken = 0, seconds = 1]: Counts, got = SCALE) =>
	drawFor([taken * 60, seconds], got);

/**
 * Chance, per 10,000, that a side goes for its first inhibitor with `open`
 * of the rival's lanes opened, their inner tower down (#1848): the share of
 * the pros' big fights (three or more rivals dead) from 20:00 that ended in
 * their first inhibitor within 60 s with that many lanes open, over the share
 * with three (`pro-towers.json`, `bigFights`). With one lane open they went
 * in after 30 % of them, with three after 79 %. With none open no base
 * turret is in reach.
 */
export function firstInhibitorChance(open: number): number {
	if (open <= 0) return 0;
	const { fights, inhibitors } = towers.bigFights;
	const last = LANES.length - 1;
	const index = min(open, LANES.length) - 1;
	return idiv(
		(inhibitors[index] as number) * (fights[last] as number) * SCALE,
		(fights[index] as number) * (inhibitors[last] as number),
	);
}

/**
 * First inhibitors with the baron's buff for each minute a side goes for one,
 * per 10,000: by one, two and three lanes open against defenders who are up,
 * and with the numbers (`drawFor`).
 *
 * Taken: 196 in 148,671 s, 433 in 98,169 and 514 in 50,810, which measure
 * 2637 ± 188, 5656 ± 272 and 7617 ± 336; the last two were 4915 and 6324, and
 * the simulation took 0.26 and 0.61 a minute. After: 387 in 101,370 s and 468
 * in 57,650, 0.23 and 0.49 against the pros' 0.23 and 0.50. With the numbers,
 * 249 in 18,317 s with one lane open measure 12,360 ± 783; with more, every
 * minute has its draw.
 */
const BARON_GOT = { even: [2433, 5656, 7617], numbers: 12_545 } as const;

/**
 * Chance, per 10,000, that a side with the baron's buff goes for its first
 * inhibitor with `open` of the rival's lanes opened (#1951): the pros' first
 * inhibitors per minute with it, from 30 s after the baron, apart with the
 * `numbers` (`hasNumbers`). Against defenders who are up they take 0.07,
 * 0.23 and 0.50 a minute with one, two and three lanes open.
 */
export function baronSiegeChance(open: number, numbers: boolean): number {
	if (open <= 0) return 0;
	const index = min(open, LANES.length) - 1;
	const counts = siege.baronSieges[numbers ? "numbers" : "even"][index] ?? [];
	return minuteDrawFor(
		counts,
		numbers ? BARON_GOT.numbers : BARON_GOT.even[index],
	);
}

/** Where the spans of `outerWithoutReach` start; the last one is open. */
const OUTER_SPANS = [15 * 60, 20 * 60, 25 * 60];
/**
 * Outer towers taken without the numbers or the baron's buff for each minute
 * one stands, over the pace of the pushes at it, per 10,000 (`drawFor`): how
 * often a push is won and takes one, less than in proportion to its pace, for
 * the ones left are the best defended.
 *
 * Taken with a first count of these (809, 480 and 287), 0.104, 0.107 and 0.070
 * a minute (some 8900, 4800 and 1900 towers), which measure 802, 479 and 272.
 * Seeds 16,000 to 19,999, which set none of them, check the result.
 */
const OUTER_GOT = [802, 479, 272] as const;

/**
 * Pace, per 10,000, of the pushes at an outer tower at second `at` of the game
 * for a side without the numbers or the baron's buff (#2005): the pros' ones
 * taken so for each minute one stands, 0.105, 0.107 and 0.074 from 15:00, 20:00
 * and 25:00, over what the simulation gets (`OUTER_GOT`).
 */
export function outerPace(at: number): number {
	const span = max(0, OUTER_SPANS.filter((from) => at >= from).length - 1);
	const [taken = 0, seconds = 1] = siege.outerWithoutReach[span] ?? [];
	return idiv(taken * 60 * SCALE * SCALE, seconds * (OUTER_GOT[span] ?? SCALE));
}

/** Where the spans of `pro-towers.json` start: 15:00, then every 5 minutes; the last one is open. */
const INNER_FROM = 15 * 60;
const INNER_SPAN = 5 * 60;

/**
 * Chance, per 10,000, that a side goes for a lane's inner tower in minute
 * `minute` of the game (#1478): the pros' inner towers taken per second they
 * stood exposed over their outer towers' in the same span. A push with the
 * numbers takes both alike (`pushChance`), so the inner ones fall on the pros'
 * timing: about a fifth of the outer ones' pace from 15:00 to 19:59 and nearly
 * the same from 25:00. Before 15:00 the first span holds.
 */
export function innerTowerChance(minute: number): number {
	const { outer, inner } = towers.laneTowers;
	const span = min(
		max(0, idiv(gameSecond(minute, 0) - INNER_FROM, INNER_SPAN)),
		outer.length - 1,
	);
	const [outerFalls = 0, outerSeconds = 0] = outer[span] ?? [];
	const [innerFalls = 0, innerSeconds = 0] = inner[span] ?? [];
	return min(
		SCALE,
		idiv(innerFalls * outerSeconds * SCALE, innerSeconds * outerFalls),
	);
}

/**
 * Share, per 10,000, of the minutes a side goes for its next inhibitor
 * without the reach of a push in which it takes one (#1848): 950 in some
 * 4,228 over 8,000 games of the real pool (seeds 0 to 7,999), 22.5 %. The
 * rest are lost to the push's own rolls or find no inhibitor in reach.
 * Measured, not set to a band: `calibration/base-turrets.test.ts` checks the
 * rate it gives.
 */
export const NEXT_TAKEN = 2247;

/**
 * Chance, per 10,000, that a side without the reach of a push goes for its
 * next inhibitor this minute: the pros' ones per minute of open base, 0.11
 * (#1474), over the share of the tries that take one (#1848).
 */
export const NEXT_CHANCE = idiv(
	plays.openBase.inhibitors * 60 * SCALE * SCALE,
	plays.openBase.seconds * NEXT_TAKEN,
);

/**
 * Base turrets taken by lane exposed for each minute a side goes for them
 * without reach, per 10,000, with one, two and three lanes open (`drawFor`).
 *
 * Taken: 112 in 727,170 s, 177 in 591,843 and 199 in 369,748, which measure
 * 1240 ± 117, 1360 ± 102 and 1775 ± 126.
 */
const BASE_GOT = [1209, 1443, 1574] as const;

/**
 * Chance, per 10,000, that a side without the reach of a push goes for the
 * base turrets this minute with `open` of the rival's lanes opened (#1848,
 * #1951): the pros' ones taken so per minute a lane stood exposed, 0.9 % with
 * one lane open, 1.9 % with two and 2.9 % with three.
 */
export function baseTurretChance(open: number): number {
	if (open <= 0) return 0;
	const index = min(open, LANES.length) - 1;
	return minuteDrawFor(
		siege.baseWithoutReach.turrets[index] ?? [],
		BASE_GOT[index],
	);
}

/**
 * Chance, per 10,000, that a push that takes a base turret goes on to its
 * inhibitor: with no fight won in the 60 s before, an inhibitor of the pros
 * followed 59 % of their base turrets within 15 s, of any lane (#1848).
 */
export const CHAIN = drawFor(towers.baseTurretChain.alone);

/** As `CHAIN`, for a side without the reach of a push: 43 % (#1951). */
export const CHAIN_WITHOUT_REACH = drawFor(siege.baseWithoutReach.followed);
