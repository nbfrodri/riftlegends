import { describe, expect, test } from "vitest";
import { activeKeys, inRange } from "../src/renderer/filters";

// #662: the filter helpers shared by the Market and the Database.

describe("inRange", () => {
	test("includes both ends and leaves a missing end open", () => {
		expect(inRange(5, { min: 5, max: 7 })).toBe(true);
		expect(inRange(7, { min: 5, max: 7 })).toBe(true);
		expect(inRange(4, { min: 5 })).toBe(false);
		expect(inRange(8, { max: 7 })).toBe(false);
		expect(inRange(-100, {})).toBe(true);
	});
});

describe("activeKeys", () => {
	const empty = {
		roles: [] as string[],
		rating: {},
		team: null as string | null,
	};

	test("lists the filters in use in the order of the empty filters", () => {
		expect(
			activeKeys(empty, { team: "t1", rating: { max: 80 }, roles: ["mid"] }),
		).toEqual(["roles", "rating", "team"]);
	});

	test("an empty list, an open range and null are not in use", () => {
		expect(
			activeKeys(empty, { roles: [], rating: { min: undefined }, team: null }),
		).toEqual([]);
	});
});
