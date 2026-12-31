import {
	type DraftEffect,
	WIN_RANGE_STEP,
	type WinChance,
} from "@rift-legends/contracts";
import { SCALE } from "../math/fixed";
import { clamp, idiv, min, roundHalfEven } from "../math/int";
import type { BestAnalyst } from "../staff/analyst";
import { ODDS_SAMPLES, rangeShift } from "./seeds";

// Plan 37 (#1657): what a team gets to know of its exact estimate. Bounds and
// widths are counted in steps of 5 points, so everything stays an integer.

const STEPS = 100 / WIN_RANGE_STEP;

/**
 * Points a draft has to move the exact estimate to count: with equal teams and
 * drafts, the sampling error reaches them 4 % of the time each way (plan 37).
 */
const MOVED_POINTS = 11;

/** An estimate of one team, final or still running. */
export interface Estimate {
	/** The id and game the samples were drawn with (`OddsKey`). */
	readonly series: string;
	readonly game: number;
	/** Series or games the team won, of `samples` simulated. */
	readonly won: number;
	readonly samples: number;
}

/**
 * Provisional, to calibrate: 35 points with Analysis 0 and 15 with 100. A
 * range also has to survive the sampling error, 4.6 points at worst: for a
 * series from 45 to 55 %, 15 points hold the real probability 76 % of the time
 * and 35, 90 %. With 10 it would be 64 %.
 */
const analystSteps = (analysis: number) => roundHalfEven(175 - analysis, 25);

/**
 * Steps a running estimate adds on each side: one standard error, at worst, of
 * what the samples left can still move it, `50 * sqrt(1/n - 1/N)` points,
 * rounded up. It is 0 with the last sample.
 */
function marginSteps(samples: number): number {
	const left = 50 ** 2 * (ODDS_SAMPLES - samples);
	let steps = 0;
	while ((steps * WIN_RANGE_STEP) ** 2 * samples * ODDS_SAMPLES < left) steps++;
	return steps;
}

/**
 * The step of the estimate is any of the range's, as the shift of the game
 * says, so the centre does not give it away. At the edge, the range moves
 * inside instead of losing width: a cut one would look more precise.
 */
function rangeOf({ series, game, won, samples }: Estimate, analysis: number) {
	const width = analystSteps(analysis);
	const margin = marginSteps(samples);
	const total = min(width + 2 * margin, STEPS);
	const before = idiv(rangeShift(series, game) * width, SCALE);
	const low = clamp(
		idiv(won * STEPS, samples) - before - margin,
		0,
		STEPS - total,
	);
	return { low: low * WIN_RANGE_STEP, high: (low + total) * WIN_RANGE_STEP };
}

/** Over 60 % is the favorite and under 40 % the underdog, both strictly. */
function wordOf({ won, samples }: Estimate) {
	if (10 * won > 6 * samples) return "favorite";
	return 10 * won < 4 * samples ? "underdog" : "even";
}

/**
 * The chances of a team as its best analyst in Analysis (`bestAnalyst`) tells
 * them, or one word without an analyst. The same estimate always gives the
 * same range, and both moments of a game share the shift: only the estimate
 * moves it.
 */
export function winChance(
	estimate: Estimate,
	analyst: BestAnalyst | undefined,
): WinChance {
	const { samples } = estimate;
	if (samples < 1) throw new RangeError("An estimate without samples");
	const provisional = samples < ODDS_SAMPLES;
	if (!analyst) return { kind: "word", word: wordOf(estimate), provisional };
	return {
		kind: "range",
		analyst: analyst.person,
		...rangeOf(estimate, analyst.rating),
		provisional,
	};
}

/**
 * What the draft gave a team, by the games it wins in each finished estimate.
 * Decided here, on the exact figures: ranges round them, and say so more often
 * by mistake.
 */
export function draftEffect(before: number, after: number): DraftEffect {
	const points = 100 * (after - before);
	const enough = MOVED_POINTS * ODDS_SAMPLES;
	if (points >= enough) return "up";
	return points <= -enough ? "down" : "same";
}
