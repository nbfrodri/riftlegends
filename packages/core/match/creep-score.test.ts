import { ROLES } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { creepScore } from "./creep-score";

describe("CS from farm gold (#1174)", () => {
	it("a minute of the role's farm is a minute of its pro CS while up, rounded (#1869)", () => {
		// 100 minutes of farm, in hundredths: the pro CS per minute of each role
		// over the share of the game it is up (1,721 timelines of 2026). The
		// jungle's is of its camps: 7.04 less 0.366 of epic monsters, over the
		// share up less 1.09 % of walks back to them (#2247).
		const pro = [853, 667.4, 900, 995, 109];
		const up = [0.9411, 0.9322, 0.9469, 0.9543, 0.9582];
		const farmed = ROLES.map((role) => creepScore(role, 30_000, 300));
		expect(farmed).toEqual([906, 716, 950, 1043, 114]);
		for (const [i, cs] of farmed.entries()) {
			expect(cs * (up[i] ?? 0)).toBeGreaterThan((pro[i] ?? 0) - 1);
			expect(cs * (up[i] ?? 0)).toBeLessThan((pro[i] ?? 0) + 1);
		}
		// Ten minutes: 90.6, 71.6, 95, 104.3 and 11.4 CS.
		expect(ROLES.map((role) => creepScore(role, 2910, 291))).toEqual([
			91, 72, 95, 104, 11,
		]);
	});

	it("a game of an older simulation keeps the value its CS was counted with", () => {
		expect(
			ROLES.map((role) => creepScore(role, 30_000, 300, { sim: 76 })),
		).toEqual([853, 704, 900, 995, 109]);
		expect(creepScore("top", 30_000, 300, { sim: 77 })).toBe(906);
	});

	it("rounds half to even", () => {
		// 50 and 150 gold, with 906 a minute, are 0.5 and 1.5 CS of a top.
		expect(creepScore("top", 50, 906)).toBe(0);
		expect(creepScore("top", 150, 906)).toBe(2);
	});

	it("is zero without farm gold or when the role farms nothing", () => {
		for (const role of ROLES) {
			expect(creepScore(role, 0, 300)).toBe(0);
			expect(creepScore(role, -10, 300)).toBe(0);
			expect(creepScore(role, 3000, 0)).toBe(0);
		}
	});

	it("never drops with more farm gold", async () => {
		await fc.assert(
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
