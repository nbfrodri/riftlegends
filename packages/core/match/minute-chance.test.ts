import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { chanceWithin } from "./minute-chance";

// #1347: with a chance `p` in a whole minute, a part of it of `s` seconds has
// `1 - (1 - p)^(s / 60)`, not `p × s / 60`. All of it in basis points.

const chances = fc.integer({ min: 0, max: 10_000 });
const seconds = fc.integer({ min: 0, max: 60 });
const expectNear = (value: number, target: number, within: number) => {
	expect(value).toBeGreaterThan(target - within);
	expect(value).toBeLessThan(target + within);
};

describe("the chance of a part of a minute (#1347)", () => {
	it.each([
		// 71.33 % in a minute: a half has 46 %, not 36 %.
		[7133, 30, 4646],
		[7133, 10, 1880],
		[5590, 1, 136],
		[5590, 10, 1276],
		[5590, 30, 3359],
		[5590, 59, 5529],
		[2525, 30, 1354],
		[5000, 45, 4054],
	])("of %i per 10,000 a minute, %i s have %i", (chance, part, expected) => {
		expect(chanceWithin(chance, part)).toBe(expected);
	});

	it("is none in no time, and the chance itself in the whole minute", async () => {
		await fc.assert(
			fc.property(chances, (chance) => {
				expect(chanceWithin(chance, 0)).toBe(0);
				expect(chanceWithin(chance, 60)).toBe(chance);
			}),
		);
	});

	it("is none of an impossible contest and all of a certain one", async () => {
		await fc.assert(
			fc.property(fc.integer({ min: 1, max: 60 }), (part) => {
				expect(chanceWithin(0, part)).toBe(0);
				expect(chanceWithin(10_000, part)).toBe(10_000);
			}),
		);
	});

	it("never falls with more seconds nor with a higher chance", async () => {
		await fc.assert(
			fc.property(chances, chances, seconds, seconds, (p, q, s, t) => {
				const [low, high] = p < q ? [p, q] : [q, p];
				const [short, long] = s < t ? [s, t] : [t, s];
				expect(chanceWithin(low, short)).toBeLessThanOrEqual(
					chanceWithin(low, long),
				);
				expect(chanceWithin(low, short)).toBeLessThanOrEqual(
					chanceWithin(high, short),
				);
			}),
		);
	});

	it("leaves an objective up after two parts as often as after both together", async () => {
		const missed = (chance: number, part: number) =>
			10_000 - chanceWithin(chance, part);
		await fc.assert(
			fc.property(
				chances,
				fc
					.integer({ min: 0, max: 60 })
					.chain((s) =>
						fc.tuple(fc.constant(s), fc.integer({ min: 0, max: 60 - s })),
					),
				(chance, [s, t]) => {
					const apart = (missed(chance, s) * missed(chance, t)) / 10_000;
					// Three values rounded to a basis point: under 2 apart.
					expectNear(apart, missed(chance, s + t), 2);
				},
			),
		);
	});

	it("is the closest basis point to the real chance", async () => {
		await fc.assert(
			fc.property(chances, seconds, (chance, part) => {
				const real = 10_000 * (1 - (1 - chance / 10_000) ** (part / 60));
				expectNear(chanceWithin(chance, part), real, 0.5 + 1e-6);
			}),
		);
	});
});
