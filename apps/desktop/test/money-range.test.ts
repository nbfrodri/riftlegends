import { createI18n } from "@rift-legends/i18n";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { valueRange } from "../../../packages/core/market/value-range";
import { valueCentre } from "../src/renderer/market-rows";
import {
	rangeFigures,
	shortRange,
	shownRange,
	spokenRange,
} from "../src/renderer/money-range";
import type { Currency } from "../src/renderer/settings/currency";

// A value the player only knows as a range (plan 30, U6 and U8).

/** The unit never goes to another line: its space does not break. */
const plain = (text: string) => text.replaceAll("\u00a0", " ");
const es = (min: number, max: number, currency: Currency = "usd") =>
	plain(shortRange({ min, max }, "es", currency));
const en = (min: number, max: number) => shortRange({ min, max }, "en", "usd");

describe("shortRange", () => {
	test("says the unit once, with the sign where each language puts it", () => {
		expect(es(1_600_000, 2_100_000)).toBe("1,6–2,1 M$");
		expect(en(1_600_000, 2_100_000)).toBe("$1.6–2.1M");
	});

	test("the column switches units at 100,000 in the displayed currency", () => {
		const range = { min: 33_900, max: 67_800 };
		expect(shortRange(range, "en", "eur", 112_999)).toBe("€30,000–60,000");
		expect(shortRange(range, "en", "eur", 113_000)).toBe("€0.03–0.06M");
	});

	test("has two decimals only below a million", () => {
		expect(es(640_000, 912_000)).toBe("0,64–0,92 M$");
		expect(es(910_000, 1_200_000)).toBe("0,91–1,2 M$");
	});

	test("U8: tells both ends of the scale, 8 M$ and 10.000 $", () => {
		expect(es(7_200_000, 10_000_000)).toBe("7,2–10 M$");
		expect(es(10_000, 14_000)).toBe("10.000–14.000 $");
		expect(en(10_000, 14_000)).toBe("$10,000–14,000");
		expect(es(88_000, 120_000)).toBe("0,08–0,12 M$");
	});

	test("rounds outwards in euros, so the value stays inside", () => {
		// 1.6 and 2.1 million dollars are 1.416 and 1.858 million euros.
		expect(es(1_600_000, 2_100_000, "eur")).toBe("1,4–1,9 M€");
		expect(es(22_000, 28_000, "eur")).toBe("19.000–25.000 €");
	});

	test("does not widen a figure that is already round", () => {
		for (let tenths = 10; tenths < 100; tenths++) {
			const dollars = tenths * 100_000;
			const { min, max } = rangeFigures(
				{ min: dollars, max: dollars },
				"en",
				"usd",
			);
			expect([min, max]).toEqual([`${tenths / 10}`, `${tenths / 10}`]);
		}
	});
});

describe("shownRange", () => {
	const anyRange = fc
		.record({
			careerSeed: fc.integer({ min: 0, max: 0xffffffff }),
			value: fc.integer({ min: 10_000, max: 8_000_000 }),
			quality: fc.integer({ min: 0, max: 100 }),
		})
		.map(({ careerSeed, value, quality }) =>
			valueRange(
				{ careerSeed, userTeam: "forge", person: "mid", year: 2026, quality },
				{ value, parts: {} },
			),
		);

	test("in dollars the core's range has nothing the screen does not tell", async () => {
		await fc.assert(
			fc.property(anyRange, (range) => {
				expect(shownRange(range, "usd")).toEqual(range);
			}),
		);
	});

	test("ranges that read the same are the same, in either currency", async () => {
		await fc.assert(
			fc.property(
				anyRange,
				anyRange,
				fc.constantFrom("usd", "eur"),
				(a, b, currency) => {
					const [one, other] = [a, b].map((range) => ({
						text: shortRange(range, "en", currency),
						shown: shownRange(range, currency),
					})) as [never, never] as [
						{ text: string; shown: typeof a },
						{ text: string; shown: typeof a },
					];
					if (one.text === other.text) expect(one.shown).toEqual(other.shown);
					expect(shortRange(one.shown, "en", currency)).toBe(one.text);
				},
			),
		);
		// 610,000 and 620,000 dollars read the same once in euros.
		const [low, high] = [690_000, 700_000].map((max) =>
			shownRange({ min: 610_000, max }, "eur"),
		) as [{ min: number; max: number }, { min: number; max: number }];
		expect(es(610_000, 690_000, "eur")).toBe(es(610_000, 700_000, "eur"));
		expect(valueCentre(low)).toBe(valueCentre(high));
	});
});

describe("spokenRange (U6)", () => {
	const spoken = async (
		locale: string,
		min: number,
		max: number,
		currency: Currency = "usd",
	) => {
		const i18n = await createI18n(locale);
		return spokenRange({ min, max }, i18n.language, currency, i18n.t);
	};

	test("is a sentence without signs", async () => {
		expect(await spoken("es-ES", 1_200_000, 1_600_000)).toBe(
			"entre 1,2 y 1,6 millones de dólares",
		);
		expect(await spoken("en-US", 1_200_000, 1_600_000)).toBe(
			"between 1.2 and 1.6 million dollars",
		);
	});

	test("counts single units for the cheapest, in either currency", async () => {
		expect(await spoken("es-ES", 20_000, 27_000)).toBe(
			"entre 20.000 y 27.000 dólares",
		);
		expect(await spoken("en-US", 22_600, 28_250, "eur")).toBe(
			"between 20,000 and 25,000 euros",
		);
	});
});
