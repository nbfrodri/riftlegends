import siege from "../../content/real/pro-base.json";
import leads from "../../content/real/pro-leads.json";
import plays from "../../content/real/pro-plays.json";
import towers from "../../content/real/pro-towers.json";
import { max, min } from "../../math";
import { idiv } from "../../math/int";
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
 * First inhibitors with the numbers and without the baron's buff for each
 * minute a side goes for one, per 10,000, with one, two and three lanes open
 * (`drawFor`).
 *
 * Counted in 8,000 games of the real pool (seeds 404,000 to 411,999). Taken:
 * 213, 238 and 252, and 258, 335 and 279 in the next 8,000: 1.07, 1.11 and 0.99
 * times the pros'.
 */
export const NUMBERS_GOT = [4075, 5850, 7315] as const;

/**
 * Chance, per 10,000, that a side with the numbers goes for its first inhibitor
 * with `open` of the rival's lanes opened, their inner tower down (#1848,
 * #2073): the pros' first inhibitors per minute with them, 0.10, 0.27 and 0.48,
 * out of the fights that end the game (`closing.ts`). With none open no base
 * turret is in reach.
 */
export function firstInhibitorChance(open: number): number {
	if (open <= 0) return 0;
	const index = min(open, LANES.length) - 1;
	return minuteDrawFor(leads.firstInhibitors[index] ?? [], NUMBERS_GOT[index]);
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
 * Counted again with the gold of #1301 in 16,000 games (850,000 to 865,999),
 * since a side further ahead wins more pushes and has fewer towers left to take:
 * with 802, 479 and 272, 0.101, 0.089 and 0.057 a minute. And the second span
 * once more in the same games with the gold weighing less before 20:00, for the
 * leads are smaller: with 401, 0.114 against the pros' 0.107.
 */
const OUTER_GOT = [771, 427, 208] as const;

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

/** Where the spans of `BARON_INNER_GOT` start: 20:00, 25:00 and 30:00; the last one is open. */
const BARON_SPANS = [20 * 60, 25 * 60, 30 * 60];
/**
 * Inner towers taken with the baron's buff and without the numbers for each
 * minute one stands exposed, over the pace of the pushes at it, per 10,000
 * (`drawFor`): with none, one and two lanes open, in each span. It is
 * measured: it falls as the game goes and rises with the lanes open.
 *
 * Counted in 16,000 games of the real pool (seeds 404,000 to 419,999) as the
 * pros' are (`tools/data-pipeline/timeline-baron-towers.ts`), again since the
 * buff helps the pushes to its last second (#2073). In the next 16,000, 0.236,
 * 0.420 and 0.465 a minute (some 6500, 8100 and 4700 towers; the pros', 0.229,
 * 0.420 and 0.477), and 0.301, 0.348 and 0.382 by span (0.286, 0.350 and 0.356).
 */
export const BARON_INNER_GOT = [
	[5110, 4515, 3375],
	[6055, 5255, 4565],
	[9050, 8090, 7130],
] as const;

/** Lanes open as `baronTowers` counts them: none, one and two. */
const lanesOpen = (open: number) => min(open, LANES.length - 1);

/**
 * Pace, per 10,000, of the pushes at an inner tower at second `at` of the game
 * for a side with the baron's buff and without the numbers, with `open` of the
 * rival's lanes opened (#2027): the pros' ones taken so for each minute one
 * stands exposed, 0.23, 0.42 and 0.48 with none, one and two, over what the
 * simulation gets (`BARON_INNER_GOT`).
 */
export function baronInnerPace(open: number, at: number): number {
	const lanes = lanesOpen(open);
	const span = max(0, BARON_SPANS.filter((from) => at >= from).length - 1);
	const [taken = 0, seconds = 1] = siege.baronTowers.inner[lanes] ?? [];
	const got = BARON_INNER_GOT[lanes]?.[span] ?? SCALE;
	return idiv(taken * 60 * SCALE * SCALE, seconds * got);
}

/**
 * Fights won with the baron's buff that an inner tower follows within 60 s for
 * each one whose winner goes for it, per 10,000, with none, one and two lanes
 * open (`drawFor`): the window may close before, or the pushes be lost.
 *
 * Counted in those next 16,000 games. In the first ones, with these, one follows
 * 78.7 %, 51.7 % and 17.7 % of some 2030, 2470 and 3440 fights; the pros',
 * 78.7 %, 51.6 % and 18.4 %.
 */
export const AFTER_FIGHT_GOT = [8485, 8075, 9040] as const;

/** Chance, per 10,000, that the winner of a fight with the baron's buff goes for an inner tower after it, with `open` lanes open when it ended (#2027). */
export function innerAfterFightChance(open: number): number {
	const lanes = lanesOpen(open);
	return drawFor(
		siege.baronTowers.afterFight[lanes] ?? [],
		AFTER_FIGHT_GOT[lanes],
	);
}

/** As `innerAfterFightChance`, for the next one once he has opened a lane after the fight, with `open` now: the pros' share with a second within the 60 s. */
export const nextInnerChance = (open: number) =>
	drawFor(siege.baronTowers.second[open - 1] ?? []);

/** Where the spans of `innerTowers` start: 15:00, 20:00, 25:00 and 30:00; the last one is open. */
const INNER_SPANS = [15 * 60, 20 * 60, 25 * 60, 30 * 60];
/**
 * Inner towers taken without the baron's buff for each minute one stands
 * exposed to a side that goes for them, per 10,000, in each span (`drawFor`):
 * a push has a pace of its own, slower without the numbers.
 *
 * Counted as `NUMBERS_GOT`, some 1360 to 3230 for each span without them and 360
 * to 1220 with them; in the next 8,000 games, 0.98 to 1.04 times the pros'
 * without them and 0.92 with them, which took that count, once.
 */
export const INNER_GOT = {
	even: [880, 745, 615, 480],
	numbers: [2390, 1895, 3035, 3335],
} as const;

/**
 * Chance, per 10,000, that a side without the baron's buff goes for the lanes'
 * inner towers in the minute of second `at` (#1478, #2073): the pros' ones
 * taken for each minute one stands exposed, with the `numbers` and without
 * them. Before 15:00 the first span holds.
 */
export function innerTowerChance(at: number, numbers: boolean): number {
	const how = numbers ? "numbers" : "even";
	const span = max(0, INNER_SPANS.filter((from) => at >= from).length - 1);
	return minuteDrawFor(
		leads.innerTowers[how][span] ?? [],
		INNER_GOT[how][span],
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
