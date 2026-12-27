import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { abs } from "../math/int";
import { hasRoom, MAX_POWER, reorder } from "./power-order";
import { tierSteps } from "./tier-steps";
import { tierCounts } from "./tiers";

// Plan 18, M7: a patch moves a champion some tier steps along the order of its
// role. The rest keep their order, and the role keeps the powers it started with.

const named = (powers: readonly number[]) =>
	new Map(powers.map((power, i) => [`c${i}`, power]));
const move = (
	power: ReadonlyMap<string, number>,
	wanted: Record<string, number>,
	curve: readonly number[] = [...power.values()],
) =>
	reorder(
		power,
		curve,
		tierCounts(power.size),
		new Map(Object.entries(wanted)),
	);
const room = (power: ReadonlyMap<string, number>, id: string, way: 1 | -1) =>
	hasRoom(tierSteps(power, tierCounts(power.size)), id, way);
const best = (power: ReadonlyMap<string, number>) =>
	[...power].sort(([, a], [, b]) => b - a).map(([id]) => id);

// Ten champions: S 1, A 2, B 3, C 3, D 1 (no S+ in so few).
const ten = named([9000, 5000, 4000, 900, 800, 700, 60, 50, 40, 1]);

const powers = fc
	.array(fc.integer({ min: 0, max: MAX_POWER }), {
		minLength: 2,
		maxLength: 60,
	})
	.map(named);
const step = fc
	.integer({ min: 5000, max: 15000 })
	.chain((size) => fc.constantFrom(size, -size));

describe("the order of power of a role", () => {
	it("moves a champion past those within the step", () => {
		// c4 is a B at 26,667: a tier up reaches the second A, at 35,000.
		const up = move(ten, { c4: 10000 });
		expect(best(up.power)).toEqual([
			"c0",
			"c1",
			"c4",
			"c2",
			"c3",
			"c5",
			"c6",
			"c7",
			"c8",
			"c9",
		]);
		expect(up.steps.get("c4")).toBe(35000 - 26667);
		// A tier down reaches the second C, at 16,667.
		const down = move(ten, { c4: -10000 });
		expect(best(down.power).indexOf("c4")).toBe(7);
		expect(down.steps.get("c4")).toBe(16667 - 26667);
	});

	it("passes one champion at least", () => {
		// The only S is a whole tier over the first A.
		const { power, steps } = move(ten, { c0: -5000 });
		expect(best(power).slice(0, 2)).toEqual(["c1", "c0"]);
		expect(steps.get("c0")).toBe(-10000);
	});

	it("gives each place its power, whoever takes it", () => {
		const { power } = move(ten, { c0: -15000, c9: 8000 });
		expect([...power.values()].sort((a, b) => b - a)).toEqual([
			...ten.values(),
		]);
		expect([...power.keys()]).toEqual([...ten.keys()]);
	});

	it("does not move who has nobody to pass", () => {
		expect(room(ten, "c0", 1)).toBe(false);
		expect(room(ten, "c0", -1)).toBe(true);
		expect(room(ten, "c9", 1)).toBe(true);
		expect(room(ten, "c9", -1)).toBe(false);
		const { power, steps } = move(ten, { c0: 9000, c9: -9000 });
		expect(power).toEqual(ten);
		expect(steps.size).toBe(0);
	});

	it("breaks a tie on the way it goes, and keeps the rest of it", () => {
		const power = named([900, 500, 500, 500, 100]);
		// Two level champions of two tiers: the id already put one first.
		const pair = named([500, 500]);
		expect([room(pair, "c0", 1), room(pair, "c1", 1)]).toEqual([false, true]);
		const up = move(power, { c3: 5000 }).power;
		expect(best(up)).toEqual(["c0", "c3", "c1", "c2", "c4"]);
		expect(up.get("c1")).toBe(up.get("c2"));
		const down = move(power, { c1: -5000 }).power;
		expect(down.get("c1")).toBeLessThan(down.get("c3") ?? 0);
		expect(down.get("c2")).toBe(down.get("c3"));
	});

	it("separates two champions sent to the same place", () => {
		const { power } = move(ten, { c8: 9000, c9: 15000 });
		expect(new Set(power.values()).size).toBe(ten.size);
	});

	it("moves two neighbours sent the same way, both of them", () => {
		const nerfed = move(named([9000, 8000, 7000, 6000, 5000]), {
			c0: -5000,
			c1: -5000,
		});
		expect(best(nerfed.power).indexOf("c0")).toBeGreaterThan(0);
		expect(best(nerfed.power).indexOf("c1")).toBeGreaterThan(1);
		const buffed = move(named([8683, 7405, 4121, 1302, 341]), {
			c3: 5000,
			c4: 5000,
		});
		expect(best(buffed.power).indexOf("c3")).toBeLessThan(3);
		expect(best(buffed.power).indexOf("c4")).toBeLessThan(4);
	});

	it("does not say it moved who only its fellows could pass", () => {
		// The first four go up: only the last one is there to be passed.
		const power = named([8683, 7405, 4121, 1302, 341]);
		const after = move(power, { c0: 8304, c1: 7476, c2: 13160, c3: 6450 });
		expect(after.steps.has("c0")).toBe(false);
		for (const id of after.steps.keys())
			expect(best(after.power).indexOf(id)).toBeLessThan(Number(id.slice(1)));
	});

	it("moves each champion its way, and keeps the order and ties of the rest", async () => {
		await fc.assert(
			fc.property(
				powers,
				powers,
				fc.array(fc.tuple(fc.nat(), step), { maxLength: 5 }),
				(power, other, picks) => {
					const ids = [...power.keys()];
					const wanted = Object.fromEntries(
						picks.map(([n, size]) => [ids[n % ids.length], size]),
					);
					const curve = ids.map((_, i) => other.get(`c${i}`) ?? 0);
					const { power: after, steps } = move(power, wanted, curve);
					const at = (id: string) => after.get(id) as number;
					expect([...after.keys()]).toEqual(ids);
					for (const value of after.values()) {
						expect(value).toBeGreaterThanOrEqual(0);
						expect(value).toBeLessThanOrEqual(MAX_POWER);
					}
					const still = best(power).filter((id) => !steps.has(id));
					for (const [i, id] of still.slice(1).entries()) {
						const above = still[i] as string;
						expect(at(above) > at(id)).toBe(
							(power.get(above) ?? 0) > (power.get(id) ?? 0),
						);
						expect(at(above)).toBeGreaterThanOrEqual(at(id));
					}
					// Who moves goes its way, by the steps it says, and ties with
					// nobody. The rest, sent or not, stay as they were.
					const counts = tierCounts(power.size);
					const [from, to] = [
						tierSteps(power, counts),
						tierSteps(after, counts),
					];
					for (const [id, taken] of steps) {
						expect(taken).toBe((to.get(id) ?? 0) - (from.get(id) ?? 0));
						expect(taken > 0).toBe((wanted[id] ?? 0) > 0);
						expect(taken).not.toBe(0);
					}
					for (const id of steps.keys())
						expect([...after.values()].filter((p) => p === at(id))).toEqual([
							at(id),
						]);
				},
			),
			{ numRuns: 300 },
		);
	});

	it("moves a champion the steps it says, as far as it was sent", async () => {
		await fc.assert(
			fc.property(powers, step, fc.nat(), (power, wanted, n) => {
				const id = `c${n % power.size}`;
				const counts = tierCounts(power.size);
				const before = tierSteps(power, counts);
				const { power: after, steps } = move(power, { [id]: wanted });
				const direction = wanted > 0 ? 1 : -1;
				const taken = steps.get(id);
				expect(taken !== undefined).toBe(room(power, id, direction));
				if (taken === undefined) return;
				const from = before.get(id) as number;
				expect(tierSteps(after, counts).get(id)).toBe(from + taken);
				expect(taken * direction).toBeGreaterThan(0);
				if (new Set(power.values()).size < power.size) return;
				// Without ties it only goes further to pass its neighbour.
				const near = [...before.values()]
					.map((at) => (at - from) * direction)
					.filter((gap) => gap > 0);
				const next = near.reduce((least, gap) => (gap < least ? gap : least));
				expect(abs(taken) <= abs(wanted) || abs(taken) === next).toBe(true);
			}),
			{ numRuns: 500 },
		);
	});
});
