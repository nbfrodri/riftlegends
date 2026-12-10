import { idiv } from "../math/int";
import type { StatBetter } from "./derive";

/** Games a player needs to rank and to show in the leaders (plan 42, P3). */
export const MIN_GAMES = 8;
/** Players with `MIN_GAMES` a cohort needs before anyone gets a percentile. */
export const MIN_COHORT = 5;

/** One player of a cohort: same role, league and season (plan 42, §3.4). */
export interface CohortEntry {
	readonly games: number;
	/** The derived figure the player sees, or `null` if it has none. */
	readonly value: number | null;
}

/**
 * Where a player ranks in a cohort of `cohort` players with `MIN_GAMES`, from
 * 0 (last) to 100 (first), or why there is no percentile.
 */
export type Percentile =
	| { readonly percentile: number; readonly cohort: number }
	| {
			readonly percentile: null;
			readonly reason: "no-data" | "few-games" | "small-cohort";
			readonly cohort: number;
	  };

/**
 * The percentile of each entry, in the same order. A neutral stat ranks like
 * one that is better high. Ties share a percentile, and the order of the
 * entries does not matter (P4, P5):
 * `P = idiv(100 × (2 × below + equal − 1), 2 × (n − 1))`, `equal` counting the
 * player.
 */
export function percentiles(
	better: StatBetter,
	entries: readonly CohortEntry[],
): Percentile[] {
	const sign = better === "low" ? -1 : 1;
	const ranked: number[] = [];
	for (const { games, value } of entries) {
		if (value !== null && games >= MIN_GAMES) ranked.push(sign * value);
	}
	const n = ranked.length;
	return entries.map(({ games, value }): Percentile => {
		if (value === null)
			return { percentile: null, reason: "no-data", cohort: n };
		if (games < MIN_GAMES)
			return { percentile: null, reason: "few-games", cohort: n };
		if (n < MIN_COHORT)
			return { percentile: null, reason: "small-cohort", cohort: n };
		const own = sign * value;
		let below = 0;
		let equal = 0;
		for (const other of ranked) {
			if (other < own) below++;
			else if (other === own) equal++;
		}
		return {
			percentile: idiv(100 * (2 * below + equal - 1), 2 * (n - 1)),
			cohort: n,
		};
	});
}

/**
 * Which figures of a comparison row are the best (R10): every tie at the top,
 * and none for a neutral stat or with fewer than two figures.
 */
export function bestInRow(
	better: StatBetter,
	values: readonly (number | null)[],
): boolean[] {
	const figures = values.filter((value) => value !== null);
	if (better === "neutral" || figures.length < 2)
		return values.map(() => false);
	const sign = better === "low" ? -1 : 1;
	let best = sign * (figures[0] ?? 0);
	for (const value of figures) if (sign * value > best) best = sign * value;
	return values.map((value) => value !== null && sign * value === best);
}
