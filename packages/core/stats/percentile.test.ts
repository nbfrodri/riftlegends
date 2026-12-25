import { MIN_COHORT, MIN_GAMES } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { DerivedStat } from "./derive";
import { bestInRow, type Percentile, percentiles } from "./percentile";

const ranked = (...values: number[]): DerivedStat[] =>
	values.map((value) => ({ value, sample: MIN_GAMES }));

const shown = (results: readonly Percentile[]) =>
	results.map((result) => result.percentile);

/** A cohort where everyone qualifies, so only the values matter. */
const qualified = fc.array(fc.integer({ min: -40, max: 40 }), {
	minLength: MIN_COHORT,
	maxLength: 14,
});

/** Any cohort: some players lack games or a figure. */
const anyCohort = fc.array(
	fc.record({
		sample: fc.integer({ min: 0, max: 16 }),
		value: fc.option(fc.integer({ min: -40, max: 40 })),
	}),
	{ maxLength: 14 },
);

describe("percentiles", () => {
	it("goes from 0 for the last to 100 for the first", () => {
		expect(shown(percentiles("high", ranked(30, 10, 50, 20, 40)))).toEqual([
			50, 0, 100, 25, 75,
		]);
	});

	it("turns the order around when low is better", () => {
		expect(shown(percentiles("low", ranked(30, 10, 50, 20, 40)))).toEqual([
			50, 100, 0, 75, 25,
		]);
	});

	it("gives 50 when everyone ties", () => {
		expect(shown(percentiles("high", ranked(7, 7, 7, 7, 7)))).toEqual([
			50, 50, 50, 50, 50,
		]);
	});

	it("gives the size of the cohort it ranks against", () => {
		const results = percentiles("high", [
			...ranked(1, 2, 3, 4, 5),
			{ value: 9, sample: 3 },
		]);
		expect(results.map((result) => result.cohort)).toEqual([5, 5, 5, 5, 5, 5]);
	});

	it("stays between 0 and 100 and does not depend on the order (P4)", async () => {
		await fc.assert(
			fc.property(
				anyCohort.chain((entries) =>
					fc.tuple(
						fc.constant(entries),
						fc.shuffledSubarray(
							entries.map((_, i) => i),
							{ minLength: entries.length },
						),
					),
				),
				([entries, order]) => {
					const results = percentiles("high", entries);
					for (const result of results) {
						if (result.percentile === null) continue;
						expect(result.percentile).toBeGreaterThanOrEqual(0);
						expect(result.percentile).toBeLessThanOrEqual(100);
						expect(Number.isInteger(result.percentile)).toBe(true);
					}
					const shuffled = percentiles(
						"high",
						order.map((i) => entries[i] as DerivedStat),
					);
					expect(shuffled).toEqual(order.map((i) => results[i]));
				},
			),
		);
	});

	it("never lowers a player for a better figure (P5)", async () => {
		await fc.assert(
			fc.property(
				qualified,
				fc.nat(),
				fc.integer({ min: 1, max: 30 }),
				(values, pick, raise) => {
					const i = pick % values.length;
					const before = percentiles("high", ranked(...values))[i];
					const after = percentiles(
						"high",
						ranked(...values.map((v, j) => (j === i ? v + raise : v))),
					)[i];
					expect(after?.percentile).toBeGreaterThanOrEqual(
						before?.percentile ?? Number.NaN,
					);
				},
			),
		);
	});

	it("never raises a player for a higher figure when low is better (P5)", async () => {
		await fc.assert(
			fc.property(
				qualified,
				fc.nat(),
				fc.integer({ min: 1, max: 30 }),
				(values, pick, raise) => {
					const i = pick % values.length;
					const before = percentiles("low", ranked(...values))[i];
					const after = percentiles(
						"low",
						ranked(...values.map((v, j) => (j === i ? v + raise : v))),
					)[i];
					expect(after?.percentile).toBeLessThanOrEqual(
						before?.percentile ?? Number.NaN,
					);
				},
			),
		);
	});

	it("gives 100 to the best of the cohort and 0 to the worst, either way (#1634)", async () => {
		await fc.assert(
			fc.property(
				fc.uniqueArray(fc.integer({ min: -40, max: 40 }), {
					minLength: MIN_COHORT,
					maxLength: 14,
				}),
				fc.constantFrom("high" as const, "low" as const),
				(values, better) => {
					const results = shown(percentiles(better, ranked(...values)));
					const sign = better === "high" ? 1 : -1;
					const order = [...values].sort((a, b) => sign * (a - b));
					expect(results[values.indexOf(order.at(-1) ?? Number.NaN)]).toBe(100);
					expect(results[values.indexOf(order[0] ?? Number.NaN)]).toBe(0);
				},
			),
		);
	});

	it("gives the same percentile to a tie (P5)", async () => {
		await fc.assert(
			fc.property(qualified, (values) => {
				const results = percentiles("high", ranked(...values));
				values.forEach((value, i) => {
					values.forEach((other, j) => {
						if (value === other) expect(results[i]).toEqual(results[j]);
					});
				});
			}),
		);
	});
});

describe("who gets a percentile (P6)", () => {
	it("needs 8 games in the stat's own sample: 7 is too few and exactly 8 counts", () => {
		const results = percentiles("high", [
			...ranked(1, 2, 3, 4),
			{ value: 9, sample: 7 },
			{ value: 5, sample: 8 },
		]);
		expect(results[4]).toEqual({
			percentile: null,
			reason: "few-games",
			cohort: 5,
		});
		expect(results[5]).toEqual({ percentile: 100, cohort: 5 });
	});

	it("needs a cohort of 5: 4 is too small and exactly 5 counts", () => {
		expect(percentiles("high", ranked(1, 2, 3, 4))).toEqual(
			Array.from({ length: 4 }, () => ({
				percentile: null,
				reason: "small-cohort",
				cohort: 4,
			})),
		);
		expect(shown(percentiles("high", ranked(1, 2, 3, 4, 5)))).toEqual([
			0, 25, 50, 75, 100,
		]);
	});

	it("leaves out a player without a figure, who gets none", () => {
		const results = percentiles("high", [
			...ranked(1, 2, 3, 4, 5),
			{ value: null, sample: 12 },
		]);
		expect(results[5]).toEqual({
			percentile: null,
			reason: "no-data",
			cohort: 5,
		});
		expect(shown(results.slice(0, 5))).toEqual([0, 25, 50, 75, 100]);
	});
});

describe("a neutral stat (user decision, 10-12)", () => {
	it("gets no percentile, with the reason", () => {
		expect(percentiles("neutral", ranked(1, 2, 3, 4, 5))).toEqual(
			Array.from({ length: 5 }, () => ({
				percentile: null,
				reason: "neutral",
				cohort: 5,
			})),
		);
	});
});

describe("bestInRow (P7)", () => {
	it("marks the highest when high is better, every tie included", () => {
		expect(bestInRow("high", [3, 5, null, 5])).toEqual([
			false,
			true,
			false,
			true,
		]);
	});

	it("marks the lowest when low is better", () => {
		expect(bestInRow("low", [1_200, 900, 1_500])).toEqual([false, true, false]);
	});

	it("marks nothing for a neutral stat", () => {
		expect(bestInRow("neutral", [2_000, 2_500])).toEqual([false, false]);
	});

	it("marks nothing with fewer than 2 figures", () => {
		expect(bestInRow("high", [7, null, null])).toEqual([false, false, false]);
	});
});
