import { describe, expect, test } from "vitest";
import {
	along,
	lanes,
	MAX_PARTICLES,
	particleCount,
	seedParticles,
	stepParticles,
} from "../src/renderer/menu-backdrop/field";
import { floor } from "../src/renderer/menu-backdrop/floor";

// The pure part of the menu backdrop (#844): energy particles and the lanes
// of the abstract Rift, without WebGL.
describe("energy particles", () => {
	test("the count follows the window area and never passes the cap", () => {
		expect(particleCount(3840, 2160)).toBe(MAX_PARTICLES);
		expect(particleCount(1280, 720)).toBeLessThanOrEqual(MAX_PARTICLES);
		expect(particleCount(640, 360)).toBeLessThan(particleCount(1280, 720));
		expect(seedParticles(3840, 2160)).toHaveLength(MAX_PARTICLES);
	});

	test("the same window gives the same field, in blue and coral", () => {
		const field = seedParticles(1366, 768);
		expect(seedParticles(1366, 768)).toEqual(field);
		expect(new Set(field.map((particle) => particle.side))).toEqual(
			new Set(["blue", "red"]),
		);
		expect(field.some((particle) => particle.reactive)).toBe(true);
		expect(field.some((particle) => !particle.reactive)).toBe(true);
	});

	test("they drift up and come back from the bottom", () => {
		const field = seedParticles(1366, 768);
		const before = field.map((particle) => particle.y);
		stepParticles(field, 0.1, 1366, 768);
		expect(field.every((particle, n) => particle.y < (before[n] ?? 0))).toBe(
			true,
		);
		const [first] = field;
		if (!first) throw new Error("no particles");
		first.y = -40;
		stepParticles(field, 0.016, 1366, 768);
		expect(first.y).toBeGreaterThan(768);
	});

	test("only the reactive ones move away from the pointer", () => {
		const free = seedParticles(1366, 768);
		const pushed = seedParticles(1366, 768);
		const reactive = pushed.findIndex((particle) => particle.reactive);
		const inert = pushed.findIndex((particle) => !particle.reactive);
		for (const index of [reactive, inert]) {
			const target = pushed[index];
			if (!target) throw new Error("missing particle");
			const pointer = { x: target.x + 20, y: target.y };
			const copy = free[index];
			if (!copy) throw new Error("missing particle");
			stepParticles([copy], 0.1, 1366, 768);
			stepParticles([target], 0.1, 1366, 768, pointer);
			if (index === reactive) expect(target.x).toBeLessThan(copy.x);
			else expect(target.x).toBe(copy.x);
		}
	});
});

describe("the abstract Rift", () => {
	test("three lanes run from the blue base to the red base", () => {
		expect(Object.keys(lanes)).toEqual(["top", "mid", "bot"]);
		for (const lane of Object.values(lanes)) {
			expect(along(lane, 0)).toEqual(lanes.mid[0]);
			expect(along(lane, 1)).toEqual(lanes.mid.at(-1));
		}
		const [start, end] = lanes.mid;
		if (!start || !end) throw new Error("mid lane");
		const middle = along(lanes.mid, 0.5);
		expect(middle.x).toBeCloseTo((start.x + end.x) / 2);
		expect(middle.y).toBeCloseTo((start.y + end.y) / 2);
	});

	test("the floor shrinks and rises towards the horizon", () => {
		const view = floor(1366, 768);
		const near = view.project({ x: 0.5, y: 1 });
		const far = view.project({ x: 0.5, y: 0 });
		const nearRight = view.project({ x: 1, y: 1 });
		const farRight = view.project({ x: 1, y: 0 });
		expect(far.y).toBeLessThan(near.y);
		expect(farRight.x - far.x).toBeLessThan(nearRight.x - near.x);
	});
});
