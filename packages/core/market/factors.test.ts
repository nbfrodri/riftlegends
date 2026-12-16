import { MARKET_VALUE } from "@rift-legends/contracts";
import { describe, expect, test } from "vitest";
import { baseValue, limited } from "./factors";

const { min, max } = MARKET_VALUE.limits;

describe("V7: limited", () => {
	test("raises a value under the minimum and says by how much", () => {
		expect(limited(6000)).toEqual({ value: min, limit: min - 6000 });
	});

	test("lowers a value over the maximum and says by how much", () => {
		expect(limited(max + 2_500_000)).toEqual({
			value: max,
			limit: -2_500_000,
		});
	});

	test("leaves a value within the limits", () => {
		expect(limited(min)).toEqual({ value: min, limit: 0 });
		expect(limited(1_234_567)).toEqual({ value: 1_234_567, limit: 0 });
		expect(limited(max)).toEqual({ value: max, limit: 0 });
	});
});

test("the base is linear between the rows of the table", () => {
	expect(baseValue(0)).toBe(20_000);
	expect(baseValue(50 * 10_000)).toBe(20_000);
	expect(baseValue(55 * 10_000)).toBe(50_000);
	expect(baseValue(72 * 10_000)).toBe(400_000);
	expect(baseValue(100 * 10_000)).toBe(6_000_000);
});
