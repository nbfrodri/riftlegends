import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { rules } from "../content/data";
import {
	effectiveHealth,
	SIEGE_MINUTE,
	siegeSeconds,
	structureSeconds,
} from "./turrets";

// Plan 38, E1 and E2 (#1115): what a tower is worth in health and how long
// its siege takes, with the health, resistances and Bulwark of patch 26.01.

const at = (minute: number, second = 0) => minute * 60 + second;
const { tower: NEXUS_TOWER_SECONDS } = rules.conversion.cost;

describe("E1 · effective health of a tower (patch 26.01)", () => {
	// Health x (200 + armor + magic resistance) / 200: half the damage of a
	// game is physical and half magic. Street towers have all four Bulwark
	// stacks (+30 of each resistance per stack); the nexus tower has none.
	it("a nexus tower is its 3,500 health at 60 and 60 resistance", () => {
		expect(effectiveHealth(4, at(20))).toBe(5600);
	});

	it("an inner and an inhibitor tower have Bulwark: 180 resistance", () => {
		expect(effectiveHealth(2, at(20))).toBe(14_000);
		expect(effectiveHealth(3, at(20))).toBe(13_300);
	});

	it("the outer tower has the same until 11:00 and loses resistance per whole minute", () => {
		expect(effectiveHealth(1, at(10, 59))).toBe(25_200);
		// 11:00 starts the decay: the first minute off comes at 12:00.
		expect(effectiveHealth(1, at(11))).toBe(25_200);
		expect(effectiveHealth(1, at(11, 59))).toBe(25_200);
		// -10 armor and -15 magic resistance per minute: 170 and 165 at 12:00, 20 and 0 from 15:00.
		expect(effectiveHealth(1, at(12))).toBe(24_075);
		expect(effectiveHealth(1, at(14, 59))).toBe(21_825);
		expect(effectiveHealth(1, at(15))).toBe(20_700);
		expect(effectiveHealth(1, at(15, 1))).toBe(20_700);
		expect(effectiveHealth(1, at(40))).toBe(20_700);
	});

	it("the outer tower is the toughest and the inhibitor tower the weakest of the street", () => {
		for (const minute of [5, 12, 20, 40]) {
			expect(effectiveHealth(1, at(minute))).toBeGreaterThan(
				effectiveHealth(2, at(minute)),
			);
			expect(effectiveHealth(2, at(minute))).toBeGreaterThan(
				effectiveHealth(3, at(minute)),
			);
		}
	});

	it("a rebuilt nexus tower is back with 40 % of its health", () => {
		expect(effectiveHealth(4, at(30), true)).toBe(2240);
	});
});

describe("E2 · seconds of a siege", () => {
	it("the nexus tower of the game's 9th minute is the base cost of a tower", () => {
		expect(
			siegeSeconds(
				NEXUS_TOWER_SECONDS,
				effectiveHealth(4, at(SIEGE_MINUTE)),
				at(SIEGE_MINUTE),
			),
		).toBe(NEXUS_TOWER_SECONDS);
	});

	it("is proportional to the effective health, rounded down", () => {
		const seconds = (tier: 1 | 2 | 3 | 4) =>
			siegeSeconds(
				11,
				effectiveHealth(tier, at(SIEGE_MINUTE)),
				at(SIEGE_MINUTE),
			);
		// 11 x 25,200 / 5,600 = 49.5; 11 x 14,000 / 5,600 = 27.5; 11 x 13,300 / 5,600 = 26.1.
		expect(seconds(1)).toBe(49);
		expect(seconds(2)).toBe(27);
		expect(seconds(3)).toBe(26);
		expect(seconds(4)).toBe(11);
	});

	it("a rebuilt nexus tower takes 40 % of the time, rounded down", () => {
		expect(
			siegeSeconds(
				11,
				effectiveHealth(4, at(SIEGE_MINUTE), true),
				at(SIEGE_MINUTE),
			),
		).toBe(4);
	});

	it("goes faster with the minute of the game, never slower (property)", async () => {
		await fc.assert(
			fc.property(
				fc.constantFrom(1, 2, 3, 4) as fc.Arbitrary<1 | 2 | 3 | 4>,
				fc.boolean(),
				fc.integer({ min: at(5), max: at(60) }),
				fc.integer({ min: 0, max: at(20) }),
				(tier, rebuilt, from, later) => {
					const now = siegeSeconds(
						11,
						effectiveHealth(tier, from, rebuilt),
						from,
					);
					const then = siegeSeconds(
						11,
						effectiveHealth(tier, from + later, rebuilt),
						from + later,
					);
					expect(then).toBeLessThanOrEqual(now);
				},
			),
		);
	});

	it("an inhibitor and a nexus also go faster with the minute, and never take 0 s", () => {
		const { inhibitor, nexus } = rules.conversion.cost;
		for (const base of [inhibitor, nexus]) {
			expect(structureSeconds(base, at(21))).toBeLessThan(
				structureSeconds(base, at(12)),
			);
			expect(structureSeconds(base, at(21))).toBeGreaterThanOrEqual(1);
			expect(structureSeconds(base, at(90))).toBeGreaterThanOrEqual(1);
		}
		expect(structureSeconds(9, at(SIEGE_MINUTE))).toBe(9);
	});

	it("a tower siege never takes 0 s either", () => {
		expect(siegeSeconds(11, effectiveHealth(4, at(90), true), at(90))).toBe(1);
	});
});
