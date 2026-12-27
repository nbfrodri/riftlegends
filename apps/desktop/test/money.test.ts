import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
	convertParts,
	currencyFormat,
	DOLLARS_PER_UNIT,
	exactMoney,
	meantMoney,
	parseMoney,
	shortMoney,
} from "../src/renderer/money";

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
	test("in dollars are the same, to the unit", async () => {
		await fc.assert(
			fc.property(breakdown, (parts) => {
				expect(convertParts(parts, "usd")).toEqual(parts);
			}),
		);
	});

	test("in euros add up to the converted total, cuts included", async () => {
		await fc.assert(
			fc.property(breakdown, (parts) => {
				const shown = amountsOf(convertParts(parts, "eur"));
				expect(sum(shown)).toBe(euros(sum(amountsOf(parts))));
			}),
		);
	});

	test("keep their order and stay within one unit of their own conversion", async () => {
		await fc.assert(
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

	test("leave a part quoted in a sentence as the sentence has it", async () => {
		await fc.assert(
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

// #1622: what is read at a glance; the tooltip keeps the whole figure.
describe("an amount in short", () => {
	const plain = (text: string) => text.replace(/\u00a0|\u202f/g, " ");
	test.each([
		["es", "usd", 4_233_380, "4,23 M$"],
		["en", "usd", 4_233_380, "$4.23M"],
		["es", "usd", 462_000, "0,46 M$"],
		["en", "eur", 1_130_000, "€1.00M"],
		["es", "eur", 11_300_000, "10,00 M€"],
		// Two decimals of a million would say nothing of these.
		["es", "usd", 9_500, "9.500 $"],
		["en", "usd", 0, "$0"],
	] as const)("%s, %s: %i is %s %s", (language, shown, dollars, text) => {
		expect(plain(shortMoney(dollars, language, shown))).toBe(text);
	});
});

describe("a figure written by hand (#1886)", () => {
	test.each([
		["560000", "es", 560_000],
		["560.000 $", "es", 560_000],
		["1.250.000", "es", 1_250_000],
		["0,56", "es", 560_000],
		["0.56", "es", 560_000],
		["1,25 M$", "es", 1_250_000],
		["2 M", "es", 2_000_000],
		["$560,000", "en", 560_000],
		["0.56", "en", 560_000],
		["1.25M", "en", 1_250_000],
	])("%s in %s is %i", (text, language, dollars) => {
		expect(parseMoney(text, language, "usd")?.dollars).toBe(dollars);
	});

	test.each(["", "nada", "1,2,3", "-5", "M", "1.25.0"])(
		"«%s» is none",
		(text) => {
			expect(parseMoney(text, "es", "usd")).toBeNull();
		},
	);

	test.each(["usd", "eur"] as const)(
		"in %s, one read on screen is that one to the dollar",
		(shown) => {
			const { format } = currencyFormat("es", shown);
			const whole = (dollars: number) =>
				format(Math.round(dollars / DOLLARS_PER_UNIT[shown]));
			const short = (dollars: number) => shortMoney(dollars, "es", shown);
			for (const read of [whole, short]) {
				const readBack = (dollars: number) =>
					parseMoney(read(dollars), "es", shown)?.dollars;
				for (let told = 453_143; told < 453_343; told++) {
					const written = readBack(told) ?? 0;
					expect(exactMoney(written, [null, 20_000, told], readBack)).toBe(
						told,
					);
				}
				expect(exactMoney(300_000, [null, 453_143], readBack)).toBe(300_000);
				// As close as it is, it does not read as the one told.
				expect(exactMoney(465_000, [470_798], readBack)).toBe(465_000);
			}
		},
	);

	// «465,000» in Spanish has decimals, and in English «465.000» has them too.
	test.each([
		["465,000", "es", 465_000, false],
		["465.000", "en", 465_000, false],
		["12,500", "es", 12_500, false],
		// It fits as it reads, or it can only be read in millions.
		["1,250", "es", 1_250_000, true],
		["0,465", "es", 465_000, true],
		["465,00", "es", 465_000_000, true],
		["465,000 M", "es", 465_000_000, true],
		// Whole, it is what it says, however much.
		["465.000.000", "es", 465_000_000, false],
	] as const)(
		"«%s» in %s, where 2 million is the most, is %i",
		(text, language, dollars, isMillions) => {
			const written = parseMoney(text, language, "usd");
			expect(
				written && meantMoney(written, { least: 0, most: 2_000_000 }),
			).toEqual({ dollars, isMillions });
		},
	);

	test("thousands below the least there can be are not meant", () => {
		const written = parseMoney("1,250", "es", "usd");
		expect(
			written && meantMoney(written, { least: 20_000, most: 900_000 }).dollars,
		).toBe(1_250_000);
	});

	test("in euros, the thousands are of euros", () => {
		const written = parseMoney("300,000", "es", "eur");
		expect(
			written && meantMoney(written, { least: 0, most: 2_000_000 }).dollars,
		).toBe(339_000);
	});

	test("a figure read on screen is never taken for another", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 0, max: 30_000_000 }),
				fc.constantFrom("es", "en"),
				fc.constantFrom("usd", "eur"),
				fc.boolean(),
				(dollars, language, shown, isShort) => {
					const text = isShort
						? shortMoney(dollars, language, shown)
						: currencyFormat(language, shown).format(
								Math.round(dollars / DOLLARS_PER_UNIT[shown]),
							);
					const written = parseMoney(text, language, shown);
					expect(
						written && meantMoney(written, { least: 0, most: dollars }).dollars,
					).toBe(written?.dollars);
				},
			),
		);
	});

	test("in euros it is worth more dollars", () => {
		expect(parseMoney("300.000 €", "es", "eur")?.dollars).toBe(339_000);
	});
});
