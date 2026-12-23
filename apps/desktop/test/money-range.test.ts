import { describe, expect, test } from "vitest";
import { rangeFigures, shortRange } from "../src/renderer/money-range";

// A value the player only knows as a range (plan 30, U6 and U8).

const es = (min: number, max: number) => shortRange({ min, max }, "es", "usd");
const en = (min: number, max: number) => shortRange({ min, max }, "en", "usd");

describe("shortRange", () => {
	test("says the unit once, with the sign where each language puts it", () => {
		expect(es(1_600_000, 2_100_000)).toBe("1,6–2,1 M$");
		expect(en(1_600_000, 2_100_000)).toBe("$1.6–2.1M");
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
		expect(shortRange({ min: 1_600_000, max: 2_100_000 }, "es", "eur")).toBe(
			"1,4–1,9 M€",
		);
		expect(shortRange({ min: 22_000, max: 28_000 }, "es", "eur")).toBe(
			"19.000–25.000 €",
		);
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
