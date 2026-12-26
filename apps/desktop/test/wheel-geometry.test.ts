import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
	LABEL_RADIUS,
	placeLabels,
	RIM,
	reach,
	spread,
	widest,
} from "../src/renderer/database/card/wheel-geometry";

// The geometry of the wheel of the cards (#2002): where each wedge, ring and
// name goes, apart from how it is drawn.

const FIVE = [5, 5, 5, 5, 5];

describe("spread", () => {
	test("the first group sits on top, centred", () => {
		const [first] = spread(FIVE);
		expect(first?.from).toBeCloseTo(-(first?.to ?? 0));
	});

	test("every wedge follows the last one and they never overlap", async () => {
		await fc.assert(
			fc.property(
				fc.array(fc.integer({ min: 1, max: 8 }), {
					minLength: 2,
					maxLength: 12,
				}),
				(sizes) => {
					const arcs = spread(sizes);
					const wedges = arcs.flatMap((arc) => arc.wedges);
					expect(arcs.map((arc) => arc.wedges.length)).toEqual(sizes);
					for (const [index, wedge] of wedges.entries()) {
						expect(wedge.to).toBeGreaterThan(wedge.from);
						const next = wedges[index + 1];
						if (next) expect(next.from).toBeGreaterThanOrEqual(wedge.to - 1e-9);
					}
					const turn = (wedges.at(-1)?.to ?? 0) - (wedges[0]?.from ?? 0);
					expect(turn).toBeLessThan(2 * Math.PI);
				},
			),
		);
	});
});

describe("reach", () => {
	test("100 touches the rim and what is under the floor still shows", () => {
		expect(reach(100, 40)).toBeCloseTo(RIM);
		expect(reach(10, 40)).toBe(reach(40, 40));
	});

	test("more is never shorter", async () => {
		const value = fc.integer({ min: 0, max: 100 });
		await fc.assert(
			fc.property(value, value, (a, b) => {
				const [low, high] = a < b ? [a, b] : [b, a];
				expect(reach(high, 40)).toBeGreaterThanOrEqual(reach(low, 40));
			}),
		);
	});
});

describe("placeLabels", () => {
	const wedges = (sizes: number[]) =>
		spread(sizes)
			.flatMap((arc) => arc.wedges)
			.map((wedge, index) => ({ ...wedge, index }));

	test("names never touch each other nor the ring", async () => {
		await fc.assert(
			fc.property(
				fc.array(fc.integer({ min: 1, max: 6 }), {
					minLength: 3,
					maxLength: 5,
				}),
				(sizes) => {
					const labels = placeLabels(wedges(sizes), 19, 226);
					expect(labels).toHaveLength(
						sizes.reduce((sum, size) => sum + size, 0),
					);
					for (const right of [true, false]) {
						const side = labels.filter((label) => label.right === right);
						for (const [index, label] of side.entries()) {
							const next = side[index + 1];
							if (next)
								expect(next.y - label.y).toBeGreaterThanOrEqual(19 - 1e-6);
							expect(Math.abs(label.y)).toBeLessThanOrEqual(226 + 1e-6);
							const near = Math.max(Math.abs(label.y) - 9.5, 0);
							if (near < LABEL_RADIUS)
								expect(Math.hypot(label.x, near)).toBeGreaterThanOrEqual(
									LABEL_RADIUS - 1e-6,
								);
						}
					}
				},
			),
		);
	});

	test("each name stays on the side of its wedge", () => {
		for (const { mid, right, x } of placeLabels(wedges(FIVE), 19, 226)) {
			expect(right).toBe(Math.sin(mid) >= 0);
			expect(x > 0).toBe(right);
		}
	});
});

test("widest: the biggest gaps first; what one of the two lacks is not a gap", () => {
	const items = [
		{ value: 50, other: 52 },
		{ value: 90, other: null },
		{ value: 40, other: 80 },
		{ value: 70, other: 60 },
	];
	expect(widest(items, 2)).toEqual([items[2], items[3]]);
});
