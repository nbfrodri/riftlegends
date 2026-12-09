import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { rules } from "../content/data";
import { abs } from "../math";
import { idiv } from "../math/int";
import { structureCost } from "./contests/conversion";
import { gameSecond } from "./player-state";

// Plan 39, N1 and N2 (#1192): the nexus towers and the nexus take the same
// seconds at any minute, as in pro games (last inhibitor to nexus ≈ 25 s at
// the median at every game length). The lanes still go faster with the
// minute (E2).

const { cost } = rules.conversion;
const at = (minute: number) => gameSecond(minute, 0);
const standing = { nexusTowers: [0, 0] as const };
const LINE = [{ kind: "tower", tier: 4 } as const, { kind: "nexus" } as const];
const LANES = [
	{ kind: "tower", tier: 1 } as const,
	{ kind: "tower", tier: 2 } as const,
	{ kind: "tower", tier: 3 } as const,
	{ kind: "inhibitor" } as const,
];
/** Pro P50, in seconds, from the last inhibitor to the nexus (plan 39, §2). */
const PRO_NEXUS_LINE = 26;

describe("N1 · the nexus line takes the same seconds at any minute", () => {
	it("a nexus tower and the nexus cost the same at minute 21 as at 60 (property)", () => {
		fc.assert(
			fc.property(
				fc.constantFrom(...LINE),
				fc.integer({ min: 21, max: 60 }),
				fc.integer({ min: 21, max: 60 }),
				(next, a, b) => {
					expect(structureCost(cost, next, standing, at(a))).toBe(
						structureCost(cost, next, standing, at(b)),
					);
				},
			),
		);
	});

	it("a whole nexus tower takes its own seconds and a rebuilt one 40 % of them (R2)", () => {
		const tower = { kind: "tower", tier: 4 } as const;
		expect(structureCost(cost, tower, standing, at(45))).toBe(cost.nexusTower);
		const rebuilt = { nexusTowers: [at(40), 0] as const };
		expect(structureCost(cost, tower, rebuilt, at(45))).toBe(
			idiv(cost.nexusTower * 40, 100),
		);
	});

	it("the towers of the lanes and the inhibitor still go faster with the minute", () => {
		for (const next of LANES) {
			expect(structureCost(cost, next, standing, at(45))).toBeLessThan(
				structureCost(cost, next, standing, at(22)),
			);
		}
	});
});

describe("N2 · two nexus towers and the nexus take the pro time (plan 39 §9, R2)", () => {
	// Pro P50 between falls: inhibitor to the first nexus tower 9 s, first to
	// second 4 s, second to the nexus 10 s; 26 s in all. A nexus tower takes
	// (26 - 10) / 2 = 8 s.
	it("two whole nexus towers and the nexus add up to the pro P50, give or take a rounding of 2 s", () => {
		for (const minute of [22, 30, 40, 55]) {
			const line =
				2 *
					structureCost(
						cost,
						{ kind: "tower", tier: 4 },
						standing,
						at(minute),
					) +
				structureCost(cost, { kind: "nexus" }, standing, at(minute));
			expect(
				abs(line - PRO_NEXUS_LINE),
				`minute ${minute}: ${line} s`,
			).toBeLessThanOrEqual(2);
		}
	});
});
