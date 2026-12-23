import { SCALE } from "../math/fixed";
import { int } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed, idWords } from "../rng/seeds";
import { createRng } from "../rng/streams";

/**
 * Series or games simulated by one estimate. One standard error, 4.6 points at
 * worst (at 50 %), stays under half of the analyst's narrowest range (plan 37,
 * W5). It is not a bound: 95 % of the even series fall within 9 points, and
 * about 27 % miss by more than 5.
 */
export const ODDS_SAMPLES = 120;

/** When a game is estimated; the numbers are seed words, so they never change. */
const MOMENTS = { beforeDraft: 0, afterDraft: 1 } as const;

/** The word of the range's shift, where the samples have their moment. */
const SHIFT = 2;

export type OddsMoment = keyof typeof MOMENTS;

export interface OddsKey {
	/** A stable id of the series: its schedule id, or its teams. Never its seed. */
	readonly series: string;
	readonly game: number;
	readonly moment: OddsMoment;
}

/**
 * The seed of each sample. They are consecutive draws of one stream, not
 * hashes of the sample's number: `deriveSeed` barely mixes its last word, so
 * those would link each sample to the next one (#1927).
 */
export function oddsSeeds({ series, game, moment }: OddsKey): number[] {
	const rng = createRng(
		deriveSeed(0, SCOPES.odds, MOMENTS[moment], game, ...idWords(series)),
	);
	return Array.from({ length: ODDS_SAMPLES }, () => rng.next() >>> 0);
}

/**
 * Where the estimate of a game falls in the analyst's range, as a fraction of
 * its width from 0 to `SCALE - 1` (plan 37, R3). It is the second draw of the
 * stream: the first ones of consecutive series are linked (#1927).
 */
export function rangeShift(series: string, game: number): number {
	const rng = createRng(
		deriveSeed(0, SCOPES.odds, SHIFT, game, ...idWords(series)),
	);
	rng.next();
	return int(rng, 0, SCALE - 1);
}
