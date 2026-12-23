import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { convertParts } from "../src/renderer/money";

// #1970: money is counted in dollars and may be shown in euros, at 1 € = 1.13 $.
// The parts of a breakdown, rounded to whole euros, still add up to its total.

const euros = (dollars: number) => Math.round(dollars / 1.13);
const sum = (amounts: readonly number[]) =>
	amounts.reduce((total, amount) => total + amount, 0);
const amount = fc.integer({ min: -20_000_000, max: 20_000_000 });
const breakdown = fc
	.array(amount, { minLength: 1, maxLength: 6 })
	.map((amounts) => amounts.map((dollars, i) => [i, dollars] as const));
const amountsOf = (parts: readonly (readonly [unknown, number])[]) =>
	parts.map(([, shown]) => shown);

describe("the parts of a breakdown in another currency", () => {
	test("in dollars are the same, to the unit", () => {
		fc.assert(
			fc.property(breakdown, (parts) => {
				expect(convertParts(parts, "usd")).toEqual(parts);
			}),
		);
	});

	test("in euros add up to the converted total, cuts included", () => {
		fc.assert(
			fc.property(breakdown, (parts) => {
				const shown = amountsOf(convertParts(parts, "eur"));
				expect(sum(shown)).toBe(euros(sum(amountsOf(parts))));
			}),
		);
	});

	test("keep their order and stay within one unit of their own conversion", () => {
		fc.assert(
			fc.property(breakdown, fc.nat(), (parts, pick) => {
				const quoted = pick % parts.length;
				const shown = convertParts(parts, "eur", quoted);
				expect(shown.map(([part]) => part)).toEqual(
					parts.map(([part]) => part),
				);
				shown.forEach(([, amount], i) => {
					const exact = (parts[i]?.[1] ?? Number.NaN) / 1.13;
					expect(Math.abs(amount - exact)).toBeLessThanOrEqual(1.000001);
				});
			}),
		);
	});

	test("leave a part quoted in a sentence as the sentence has it", () => {
		fc.assert(
			fc.property(breakdown, fc.nat(), (parts, pick) => {
				const quoted = pick % parts.length;
				const shown = amountsOf(convertParts(parts, "eur", quoted));
				expect(shown[quoted]).toBe(euros(parts[quoted]?.[1] ?? Number.NaN));
				expect(sum(shown)).toBe(euros(sum(amountsOf(parts))));
			}),
		);
	});

	test("the odd euro is taken from the part that rounding moved the most", () => {
		// 3.54 + 11.504 + 7.08 = 22.12, but rounded one by one they add up to 23.
		const parts = [
			["base", 4],
			["prizes", 13],
			["fans", 8],
		] as const;
		expect(convertParts(parts, "eur")).toEqual([
			["base", 4],
			["prizes", 11],
			["fans", 7],
		]);
	});
});
