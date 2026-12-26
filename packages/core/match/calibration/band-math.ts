import type { BandRow } from "./bands";

// The measures of `calibration.test.ts`, shared by the report rows of the
// bands that only the tests judged before #1373.

/** The value at a share of the sorted list, as the tests read P10, P50 and P90. */
export const at = (values: readonly number[], share: number) => {
	const list = [...values].sort((a, b) => a - b);
	return list[(list.length * share - ((list.length * share) % 1)) | 0] ?? 0;
};
export const gap = (a: number, b: number) => (a > b ? a - b : b - a);
/** Share of the list that passes, 0 for an empty list. */
export const rate = <T>(list: readonly T[], test: (item: T) => boolean) =>
	list.length ? list.filter(test).length / list.length : 0;
/** Mean of the list, 0 for an empty list. */
export const mean = (values: readonly number[]) =>
	values.reduce((a, b) => a + b, 0) / (values.length || 1);
/** Mean, P10 and P90, the mean summed in sorted order as the tests do. */
export const spread = (values: readonly number[]) => {
	const list = [...values].sort((a, b) => a - b);
	return [mean(list), at(list, 0.1), at(list, 0.9)] as const;
};
/** Games, mean and variance of a histogram: `counts[n]` games with `n`. */
export function histogram(counts: readonly number[]) {
	const games = counts.reduce((all, n) => all + n, 0);
	const mean = counts.reduce((all, n, value) => all + n * value, 0) / games;
	const variance =
		counts.reduce((all, n, value) => all + n * (value - mean) ** 2, 0) / games;
	return { games, mean, variance };
}
/** As `histogram`, of the values, one per game. */
export function tally(values: readonly number[]) {
	const counts: number[] = [];
	for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
	return histogram(Array.from(counts, (n) => n ?? 0));
}
export const f = (value: number, digits = 1) => value.toFixed(digits);
export const fs = (values: readonly number[], digits = 1) =>
	values.map((value) => f(value, digits)).join(" / ");

/** A row whose value must sit between `min` and `max`. */
export const between = (
	band: string,
	value: number,
	min: number,
	max: number,
	digits = 1,
): BandRow => ({
	band,
	measured: f(value, digits),
	limit: `${min} to ${max}`,
	holds: value >= min && value <= max,
});

/** A row whose value must sit within `limit` of the pro one. */
export const near = (
	band: string,
	value: number,
	pro: number,
	limit: string,
	within: number,
	digits = 1,
): BandRow => ({
	band,
	measured: f(value, digits),
	limit,
	holds: gap(value, pro) <= within,
});

/** A row whose value must be at least `min`. */
export const atLeast = (
	band: string,
	value: number,
	min: number,
	digits = 1,
): BandRow => ({
	band,
	measured: f(value, digits),
	limit: `at least ${min}`,
	holds: value >= min,
});

/** Limits a value must stay within; either side may be open. */
export type Bounds = { readonly min?: number; readonly max?: number };
export const within = (value: number, { min, max }: Bounds) =>
	(min === undefined || value >= min) && (max === undefined || value <= max);

/** A share judged as a fraction, as the tests do, and shown in %. */
export const percentRow = (
	band: string,
	fraction: number,
	bounds: Bounds,
	limit: string,
	digits = 1,
): BandRow => ({
	band,
	measured: f(fraction * 100, digits),
	limit,
	holds: within(fraction, bounds),
});
