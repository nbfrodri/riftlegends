import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { abs } from "../../math";
import { roundHalfEven } from "../../math/int";
import { capComposition } from "./cap";

const causes = (
	identity: number,
	coherence: number,
	damage: number,
	lockdown: number,
) =>
	[
		{ key: "identity", points: identity },
		{ key: "coherence", points: coherence },
		{ key: "damage", points: damage },
		{ key: "lockdown", points: lockdown },
	] as const;
const sum = (list: readonly { points: number }[]) =>
	list.reduce((total, c) => total + c.points, 0);
const size = (list: readonly { points: number }[]) =>
	list.reduce((total, c) => total + abs(c.points), 0);

describe("C8 · the global cap of the composition: 8 points per contest (#351)", () => {
	it("leaves the four factors as they are up to 8 points", () => {
		const under = causes(45_000, -25_000, 10_000, 0);
		expect(capComposition(under)).toEqual(under);
		const at = causes(45_000, 25_000, 0, -10_000);
		expect(capComposition(at)).toEqual(at);
	});

	it("scales them down in proportion past 8 points", () => {
		// 4.5 + 2.5 + 3 + 3 = 13 points, all for blue: each keeps 8/13 of its own.
		const capped = capComposition(causes(45_000, 25_000, 30_000, 30_000));
		expect(sum(capped)).toBe(80_000);
		expect(capped.map((c) => c.key)).toEqual([
			"identity",
			"coherence",
			"damage",
			"lockdown",
		]);
		// 27,692.3, 15,384.6 and 18,461.5 twice: the two units left go to the
		// largest remainders, coherence and then damage before lockdown by key.
		expect(capped.map((c) => c.points)).toEqual([
			27_692, 15_385, 18_462, 18_461,
		]);
	});

	it("rounds the net margin before sharing the rest, with mixed signs", () => {
		const capped = capComposition(causes(45_000, -25_000, -30_000, 30_000));
		// 13 points of size, 2 of net: the net becomes 2 × 8/13 = 12,307.7.
		expect(sum(capped)).toBe(12_308);
		expect(size(capped)).toBeLessThanOrEqual(80_000);
	});

	it("keeps the net margin and never passes the cap", async () => {
		const points = fc.integer({ min: -45_000, max: 45_000 });
		await fc.assert(
			fc.property(points, points, points, points, (a, b, c, d) => {
				const list = causes(a, b, c, d);
				const capped = capComposition(list);
				const total = size(list);
				expect(size(capped)).toBeLessThanOrEqual(80_000);
				expect(sum(capped)).toBe(
					total <= 80_000
						? sum(list)
						: roundHalfEven(sum(list) * 80_000, total),
				);
				// No factor changes sign or grows.
				capped.forEach((cause, i) => {
					const before = list[i]?.points ?? 0;
					expect(cause.points * before).toBeGreaterThanOrEqual(0);
					expect(abs(cause.points)).toBeLessThanOrEqual(abs(before));
				});
			}),
		);
	});

	it("swapping sides swaps every capped factor", async () => {
		const points = fc.integer({ min: -45_000, max: 45_000 });
		await fc.assert(
			fc.property(points, points, points, points, (a, b, c, d) => {
				const blue = capComposition(causes(a, b, c, d));
				const red = capComposition(causes(-a || 0, -b || 0, -c || 0, -d || 0));
				expect(red.map((x) => x.points)).toEqual(
					blue.map((x) => -x.points || 0),
				);
			}),
		);
	});
});
