import { ROLES, type Role } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CHAMPION_KINDS, killFactor } from "../champion-kind";
import { ASSIST_BASE, KILL_BASE, roleWeights } from "./weights";

const neutral = {
	mechanics: 50,
	positioning: 50,
	communication: 50,
	teamfight: 50,
};

describe("R1: attribution weights", () => {
	it("start from the base weights of each role with a neutral player", () => {
		for (const role of ROLES) {
			const w = roleWeights(role, [], neutral);
			expect(w.kill).toBe(KILL_BASE[role] * 1_000_000);
			expect(w.assist).toBe(ASSIST_BASE[role] * 1_000_000);
		}
	});

	it("scale the kill weight by the pro share of the champion's kind (#326)", () => {
		const base = roleWeights("top", [], neutral).kill;
		expect(roleWeights("top", [], neutral, "tank").kill).toBe(
			(base * killFactor("top", "tank")) / 1000,
		);
		expect(roleWeights("top", [], neutral, "tank").kill).toBeLessThan(base);
		expect(roleWeights("top", [], neutral, "carry").kill).toBeGreaterThan(base);
		expect(
			roleWeights("support", [], neutral, "assassin").kill,
		).toBeGreaterThan(roleWeights("support", [], neutral).kill);
	});

	it("leave the archetypes to the assists: carries and dives no longer score more", () => {
		const base = roleWeights("mid", [], neutral);
		for (const archetype of ["carry", "hypercarry", "dive", "utility"] as const)
			expect(roleWeights("mid", [archetype], neutral).kill).toBe(base.kill);
		for (const archetype of ["engage", "peel", "utility"] as const) {
			expect(roleWeights("mid", [archetype], neutral).assist).toBeGreaterThan(
				base.assist,
			);
		}
		expect(roleWeights("mid", ["carry"], neutral).assist).toBeLessThan(
			base.assist,
		);
		expect(roleWeights("mid", ["carry", "utility"], neutral).assist).toBe(
			base.assist,
		);
	});

	it("raise with the attributes that matter and never move more than 25 % per factor", () => {
		const base = roleWeights("bot", [], neutral);
		const sharp = roleWeights("bot", [], {
			...neutral,
			mechanics: 100,
			positioning: 100,
		});
		const dull = roleWeights("bot", [], {
			...neutral,
			mechanics: 0,
			positioning: 0,
		});
		expect(sharp.kill).toBeGreaterThan(base.kill);
		expect(dull.kill).toBeLessThan(base.kill);
		expect(sharp.kill).toBeLessThanOrEqual((base.kill * 125) / 100);
		expect(dull.kill).toBeGreaterThanOrEqual((base.kill * 75) / 100);
		const vocal = roleWeights("bot", [], {
			...neutral,
			communication: 100,
			teamfight: 100,
		});
		expect(vocal.assist).toBeGreaterThan(base.assist);
		expect(vocal.assist).toBeLessThanOrEqual((base.assist * 125) / 100);
		const worst = roleWeights(
			"bot",
			["carry", "hypercarry"],
			{ ...neutral, mechanics: 100, positioning: 100 },
			"carry",
		);
		expect(worst.kill).toBeLessThanOrEqual(
			(base.kill * killFactor("bot", "carry") * 125) / 100_000,
		);
	});

	it("leave the support the smallest kill weight and the largest assist weight", () => {
		const of = (role: Role) => roleWeights(role, [], neutral);
		for (const role of ROLES.filter((r) => r !== "support")) {
			expect(of("support").kill).toBeLessThan(of(role).kill);
			expect(of("support").assist).toBeGreaterThan(of(role).assist);
		}
	});

	it("never give the support a kill weight as high as the ADC's (#326)", async () => {
		const attribute = fc.integer({ min: 0, max: 100 });
		const kind = fc.option(fc.constantFrom(...CHAMPION_KINDS), { nil: null });
		await fc.assert(
			fc.property(
				kind,
				kind,
				fc.record({
					mechanics: attribute,
					positioning: attribute,
					communication: attribute,
					teamfight: attribute,
				}),
				fc.record({
					mechanics: attribute,
					positioning: attribute,
					communication: attribute,
					teamfight: attribute,
				}),
				(support, bot, a, b) => {
					expect(roleWeights("support", [], a, support).kill).toBeLessThan(
						roleWeights("bot", [], b, bot).kill,
					);
				},
			),
		);
	});
});
