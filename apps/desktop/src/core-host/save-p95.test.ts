import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { percentile } from "../../../../packages/persistence/test/disk-probe";
import { judgeRounds } from "./save-p95.fixtures";

// #1416: the save budget of `season-size.bench` is judged on several rounds of
// the same deterministic career, so one noisy round on the runner's disk does
// not decide it.

describe("percentile", () => {
	test("reads the nearest rank, as the benches always have", () => {
		const values = Array.from({ length: 20 }, (_, i) => i + 1);
		expect(percentile(values, 0.95)).toBe(20);
		expect(percentile(values, 0.5)).toBe(11);
		expect(percentile([3, 1, 2], 0.95)).toBe(3);
	});

	test("is zero without values", () => {
		expect(percentile([], 0.95)).toBe(0);
	});
});

describe("judgeRounds", () => {
	test("judges the median round's p95 and reports every round", () => {
		const verdict = judgeRounds(
			[
				[10, 12, 40],
				[10, 11, 30],
				[9, 13, 90],
			],
			50,
		);
		expect(verdict.rounds).toEqual([40, 30, 90]);
		expect(verdict.judged).toBe(40);
		expect(verdict.fits).toBe(true);
	});

	test("one noisy round out of three does not fail the budget", () => {
		const verdict = judgeRounds(
			[
				[20, 25],
				[400, 900],
				[22, 24],
			],
			50,
		);
		expect(verdict.judged).toBe(25);
		expect(verdict.fits).toBe(true);
	});

	test("two slow rounds out of three fail it", () => {
		const verdict = judgeRounds(
			[
				[20, 60],
				[55, 70],
				[22, 24],
			],
			50,
		);
		expect(verdict.judged).toBe(60);
		expect(verdict.fits).toBe(false);
	});

	test("the budget is a strict upper bound", () => {
		expect(judgeRounds([[50]], 50).fits).toBe(false);
		expect(judgeRounds([[49.9]], 50).fits).toBe(true);
	});

	test("with an even number of rounds it takes the slower middle one", () => {
		expect(judgeRounds([[10], [20], [30], [40]], 50).judged).toBe(30);
	});

	test("refuses to judge without rounds or with an empty round", () => {
		expect(() => judgeRounds([], 50)).toThrow();
		expect(() => judgeRounds([[10], []], 50)).toThrow();
	});

	const rounds = fc.array(
		fc.array(fc.double({ min: 0, max: 1000, noNaN: true }), {
			minLength: 1,
			maxLength: 30,
		}),
		{ minLength: 1, maxLength: 7 },
	);

	test("the judged value is one of the rounds, between the fastest and the slowest", async () => {
		await fc.assert(
			fc.property(rounds, (values) => {
				const { judged, rounds: p95s } = judgeRounds(values, 50);
				expect(p95s).toContain(judged);
				expect(judged).toBeGreaterThanOrEqual(Math.min(...p95s));
				expect(judged).toBeLessThanOrEqual(Math.max(...p95s));
			}),
		);
	});

	test("one slow round among an odd count of rounds that fit never fails the budget", async () => {
		const fitting = fc.array(fc.double({ min: 0, max: 49.9, noNaN: true }), {
			minLength: 1,
			maxLength: 30,
		});
		const anything = fc.array(fc.double({ min: 0, max: 1e6, noNaN: true }), {
			minLength: 1,
			maxLength: 30,
		});
		await fc.assert(
			fc.property(
				fc
					.integer({ min: 1, max: 3 })
					.chain((pairs) =>
						fc.array(fitting, { minLength: 2 * pairs, maxLength: 2 * pairs }),
					),
				anything,
				fc.nat(),
				(fit, slow, at) => {
					const values = [...fit];
					values.splice(at % (fit.length + 1), 0, slow);
					expect(judgeRounds(values, 50).fits).toBe(true);
				},
			),
		);
	});
});
