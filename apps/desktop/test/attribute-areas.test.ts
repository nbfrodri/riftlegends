import {
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
} from "@rift-legends/contracts";
import { describe, expect, test } from "vitest";
import {
	ATTRIBUTE_AREAS,
	areaAverage,
	areaAverages,
} from "../src/renderer/attribute-areas";

const flat = (value: number) =>
	Object.fromEntries(PLAYER_ATTRIBUTES.map((key) => [key, value])) as Record<
		PlayerAttribute,
		number
	>;

describe("attribute areas (#858)", () => {
	test("each of the 20 attributes belongs to exactly one area", () => {
		const keys = ATTRIBUTE_AREAS.flatMap(([, keys]) => [...keys]);
		expect([...keys].sort()).toEqual([...PLAYER_ATTRIBUTES].sort());
		expect(ATTRIBUTE_AREAS.map(([area]) => area)).toEqual([
			"lane",
			"map",
			"fight",
			"mental",
			"team",
		]);
	});

	test("the average of an area is a whole number, rounded half up", () => {
		const attributes = { ...flat(50), lanes: 70, farming: 71, waves: 71 };
		// 212 / 3 = 70.67
		expect(areaAverage(attributes, ["lanes", "farming", "waves"])).toBe(71);
		// 141 / 2 = 70.5: half goes up.
		expect(areaAverage(attributes, ["lanes", "farming"])).toBe(71);
		// 211 / 3 = 70.33
		expect(
			areaAverage({ ...attributes, waves: 70 }, ["lanes", "farming", "waves"]),
		).toBe(70);
		expect(areaAverage(flat(0), ["macro", "vision"])).toBe(0);
		expect(areaAverage(flat(100), ["macro", "vision"])).toBe(100);
	});

	test("stays between the lowest and highest attribute of the area", () => {
		for (let low = 0; low <= 100; low += 7)
			for (let high = low; high <= 100; high += 11) {
				const value = areaAverage({ ...flat(low), vision: high }, [
					"macro",
					"roaming",
					"vision",
				]);
				expect(Number.isInteger(value)).toBe(true);
				expect(value).toBeGreaterThanOrEqual(low);
				expect(value).toBeLessThanOrEqual(high);
			}
	});

	test("gives one average per area, in the order of the card", () => {
		const attributes = { ...flat(60), teamfight: 80, mechanics: 90 };
		expect(areaAverages(attributes)).toEqual([
			{ area: "lane", value: 60 },
			{ area: "map", value: 60 },
			// (80 + 90 + 60 + 60) / 4 = 72.5
			{ area: "fight", value: 73 },
			{ area: "mental", value: 60 },
			{ area: "team", value: 60 },
		]);
	});
});
