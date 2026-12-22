import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { abs } from "../math/int";
import { MAX_POWER, powerLadder } from "./power-ladder";
import { tierSteps } from "./tier-steps";
import { tierCounts } from "./tiers";

// Plan 18, M7: a patch moves a champion some tier steps, whatever the gaps of
// power around it, since the power is presence.

const powers = fc
	.array(fc.integer({ min: 0, max: MAX_POWER }), {
		minLength: 1,
		maxLength: 60,
	})
	.map((values) => new Map(values.map((power, i) => [`c${i}`, power])));
const step = fc
	.integer({ min: 5000, max: 15000 })
	.chain((size) => fc.constantFrom(size, -size));

const ladderOf = (power: ReadonlyMap<string, number>) =>
	powerLadder(power, tierCounts(power.size));

describe("the power ladder of a role", () => {
	it("moves a champion past those within the step", () => {
		// Ten champions: S 1, A 2, B 3, C 3, D 1 (no S+ in so few).
		const power = new Map(
			[9000, 5000, 4000, 900, 800, 700, 60, 50, 40, 1].map((p, i) => [
				`c${i}`,
				p,
			]),
		);
		const ladder = ladderOf(power);
		// c4 is a B at 26,667: one tier up is between the two A, at 36,667.
		expect(ladder.move("c4", 10000)).toEqual({ step: 10000, power: 4333 });
		// Down, between the first C, at 20,000, and the second, at 16,667.
		expect(ladder.move("c4", -8000)).toEqual({ step: -8000, power: 56 });
	});

	it("can take the best champion higher, and nobody past the limits", () => {
		const power = new Map([
			["a", 6000],
			["b", 10],
		]);
		const ladder = ladderOf(power);
		const best = ladder.move("a", 5000);
		expect(best?.power).toBeGreaterThan(6000);
		expect(best?.power).toBeLessThanOrEqual(MAX_POWER);
		expect(ladder.move("b", -60000)?.power).toBe(0);
		expect(ladder.move("a", 60000)?.power).toBe(MAX_POWER);
	});

	it("does not move a champion already at its limit", () => {
		const ladder = ladderOf(
			new Map([
				["a", MAX_POWER],
				["b", 0],
			]),
		);
		expect(ladder.move("a", 5000)).toBeUndefined();
		expect(ladder.move("b", -5000)).toBeUndefined();
		expect(ladder.move("nobody", 5000)).toBeUndefined();
	});

	it("passes a whole tie, even the part of it in the next tier", () => {
		// Ten equal champions fill every tier by id: nothing is between them.
		const power = new Map(Array.from({ length: 10 }, (_, i) => [`c${i}`, 0]));
		expect(ladderOf(power).move("c9", 5000)).toEqual({ step: 5000, power: 1 });
	});

	it("moves the power the way of the step, within it and the limits", () => {
		fc.assert(
			fc.property(powers, step, fc.nat(), (power, wanted, n) => {
				const ids = [...power.keys()];
				const id = ids[n % ids.length] as string;
				const before = tierSteps(power, tierCounts(power.size));
				const own = power.get(id) as number;
				const from = before.get(id) as number;
				const moved = ladderOf(power).move(id, wanted);
				if (!moved) {
					expect(own).toBe(wanted > 0 ? MAX_POWER : 0);
					return;
				}
				const up = wanted > 0;
				expect(moved.power > own).toBe(up);
				expect(moved.power).not.toBe(own);
				expect(moved.step > 0).toBe(up);
				expect(abs(moved.step)).toBeLessThanOrEqual(abs(wanted));
				expect(moved.power).toBeGreaterThanOrEqual(0);
				expect(moved.power).toBeLessThanOrEqual(MAX_POWER);
				// It passes nobody further away than its step, and everyone nearer.
				for (const [other, at] of before) {
					const rival = power.get(other) as number;
					// A tie can span two tiers, and one point passes all of it.
					if (rival === own) continue;
					if (at > from + moved.step && at > from)
						expect(rival).toBeGreaterThanOrEqual(moved.power);
					if (at < from + moved.step && at < from)
						expect(rival).toBeLessThanOrEqual(moved.power);
					if (at > from && at <= from + moved.step)
						expect(rival).toBeLessThanOrEqual(moved.power);
					if (at < from && at >= from + moved.step)
						expect(rival).toBeGreaterThanOrEqual(moved.power);
				}
			}),
			{ numRuns: 500 },
		);
	});
});
