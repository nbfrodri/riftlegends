import { ROLES } from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { creepScore } from "./creep-score";

describe("CS from farm gold (#1174)", () => {
	it("a minute of the role's farm is a minute of its pro CS, rounded", () => {
		// 100 minutes of farm: the pro CS per minute of each role, in hundredths.
		expect(ROLES.map((role) => creepScore(role, 30_000, 300))).toEqual([
			853, 704, 900, 995, 109,
		]);
		// Ten minutes: 85.3, 70.4, 90, 99.5 and 10.9 CS.
		expect(ROLES.map((role) => creepScore(role, 2910, 291))).toEqual([
			85, 70, 90, 100, 11,
		]);
	});

	it("rounds half to even", () => {
		// 50 and 150 gold, with 853 a minute, are 0.5 and 1.5 CS of a top.
		expect(creepScore("top", 50, 853)).toBe(0);
		expect(creepScore("top", 150, 853)).toBe(2);
	});

	it("is zero without farm gold or when the role farms nothing", () => {
		for (const role of ROLES) {
			expect(creepScore(role, 0, 300)).toBe(0);
			expect(creepScore(role, -10, 300)).toBe(0);
			expect(creepScore(role, 3000, 0)).toBe(0);
		}
	});

	it("never drops with more farm gold", () => {
		fc.assert(
			fc.property(
				fc.constantFrom(...ROLES),
				fc.integer({ min: 0, max: 40_000 }),
				fc.integer({ min: 0, max: 5000 }),
				fc.integer({ min: 1, max: 1000 }),
				(role, gold, more, perMinute) =>
					creepScore(role, gold + more, perMinute) >=
					creepScore(role, gold, perMinute),
			),
		);
	});
});
