import { TIERS } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Tier, tierCounts, tiersOf } from "./tiers";

// Plan 18, M3: the tiers of a role are its power sorted into slots, so a
// change of power moves champions between tiers and never the distribution.

const powers = fc
	.uniqueArray(fc.string({ minLength: 1, maxLength: 6 }), { maxLength: 120 })
	.chain((ids) =>
		fc
			.array(fc.integer({ min: 0, max: 10000 }), {
				minLength: ids.length,
				maxLength: ids.length,
			})
			.map((values) => new Map(ids.map((id, i) => [id, values[i] ?? 0]))),
	);

const countOf = (tiers: ReadonlyMap<string, Tier>) =>
	TIERS.map((tier) => [...tiers.values()].filter((t) => t === tier).length);

const slotsOf = (champions: number) =>
	tierCounts(champions).map(([, count]) => count);

describe("tiersOf (M3)", () => {
	it("keeps the quotas of the role whatever the power", async () => {
		await fc.assert(
			fc.property(powers, (power) => {
				expect(countOf(tiersOf(power))).toEqual(slotsOf(power.size));
			}),
		);
	});

	it("never gives more power a worse tier", async () => {
		await fc.assert(
			fc.property(powers, (power) => {
				const tiers = tiersOf(power);
				const rank = (id: string) => TIERS.indexOf(tiers.get(id) ?? "D");
				for (const [a, high] of power)
					for (const [b, low] of power)
						if (high > low) expect(rank(a)).toBeLessThanOrEqual(rank(b));
			}),
		);
	});

	it("does not depend on the order of the champions", async () => {
		await fc.assert(
			fc.property(powers, (power) => {
				const reversed = new Map([...power].reverse());
				expect(new Map([...tiersOf(reversed)].sort())).toEqual(
					new Map([...tiersOf(power)].sort()),
				);
			}),
		);
	});

	it("breaks ties by id", () => {
		const tiers = tiersOf(
			new Map([
				["b", 5],
				["c", 5],
				["a", 5],
			]),
		);
		expect(Object.fromEntries(tiers)).toEqual({ a: "A", b: "B", c: "C" });
	});

	it("takes other slots than the quotas", () => {
		const power = new Map([
			["a", 1],
			["b", 2],
			["c", 3],
		]);
		const slots = [
			["S", 1],
			["D", 2],
		] as const;
		expect(Object.fromEntries(tiersOf(power, slots))).toEqual({
			c: "S",
			b: "D",
			a: "D",
		});
	});
});

describe("tierCounts", () => {
	it.each([
		[0, [0, 0, 0, 0, 0, 0]],
		[1, [0, 0, 0, 1, 0, 0]],
		[16, [0, 2, 2, 5, 5, 2]],
		[100, [3, 8, 17, 27, 30, 15]],
	])("shares %i champions by quota", (champions, counts) => {
		expect(slotsOf(champions)).toEqual(counts);
	});
});
