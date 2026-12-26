import { TIERS } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ceilDiv } from "../math/int";
import { tierSteps } from "./tier-steps";
import { tierCounts, tiersOf } from "./tiers";

// Plan 18, §4: the power of a role in tier steps, the unit of the regional
// bias and the staff error. One step (10,000) is one tier anywhere.

const powers = fc
	.array(fc.integer({ min: 0, max: 10000 }), { maxLength: 80 })
	.map((values) => new Map(values.map((value, i) => [`c${i}`, value])));

describe("tierSteps", () => {
	it("spreads the champions of a tier evenly below its top", () => {
		const power = new Map([
			["a", 5000],
			["b", 90],
			["c", 80],
			["d", 1],
			["e", 0],
		]);
		const counts = [
			["S+", 1],
			["S", 0],
			["A", 3],
			["B", 0],
			["C", 0],
			["D", 1],
		] as const;
		expect(Object.fromEntries(tierSteps(power, counts))).toEqual({
			a: 60000,
			b: 40000,
			c: 36667,
			d: 33333,
			e: 10000,
		});
	});

	it("gives champions of equal power in a tier the mean of their places", () => {
		const level = ["a", "b", "c", "d"].map((id) => [id, 50] as const);
		expect(Object.fromEntries(tierSteps(new Map(level), [["A", 4]]))).toEqual({
			a: 6250,
			b: 6250,
			c: 6250,
			d: 6250,
		});
		// "a" is over the cut, so only the three below it share a place.
		expect(
			Object.fromEntries(
				tierSteps(new Map([["top", 90], ...level]), [
					["A", 2],
					["B", 3],
				]),
			),
		).toEqual({ top: 20000, a: 15000, b: 6667, c: 6667, d: 6667 });
	});

	it("is the same whatever the gaps of power", () => {
		const wide = new Map([
			["a", 9000],
			["b", 40],
			["c", 0],
		]);
		const narrow = new Map([
			["a", 52],
			["b", 51],
			["c", 50],
		]);
		expect(tierSteps(wide, tierCounts(3))).toEqual(
			tierSteps(narrow, tierCounts(3)),
		);
	});

	it("gives the tier back and never moves two champions past each other", async () => {
		await fc.assert(
			fc.property(powers, (power) => {
				const counts = tierCounts(power.size);
				const steps = tierSteps(power, counts);
				const tiers = tiersOf(power, counts);
				expect(tiersOf(steps, counts)).toEqual(tiers);
				for (const [id, step] of steps)
					expect(TIERS[6 - ceilDiv(step, 10000)]).toBe(tiers.get(id));
			}),
		);
	});
});
