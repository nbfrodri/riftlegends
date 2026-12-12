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
/** Mean, P10 and P90. */
export const spread = (values: readonly number[]) =>
	[mean(values), at(values, 0.1), at(values, 0.9)] as const;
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

/** A row whose value must be at most `max`. */
export const atMost = (
	band: string,
	value: number,
	max: number,
	digits = 1,
): BandRow => ({
	band,
	measured: f(value, digits),
	limit: `at most ${max}`,
	holds: value <= max,
});
