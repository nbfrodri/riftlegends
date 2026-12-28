import { ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import players from "../content/real/players.json";
import { VISION_30 } from "./calibration/pro-bands";
import { visionScore, wardsOf } from "./vision";

const HALF_HOUR = 1800;

describe("the vision score of an average pro (K17, #540)", () => {
	// The base of each role is the pros' mean, so it belongs to the average
	// player of the real teams, not to one with a lower attribute.
	it.each(ROLES)("a %s scores the pros' mean", (role) => {
		const own = players.filter((player) => player.role === role);
		const mean =
			own.reduce((sum, player) => sum + player.attributes.vision, 0) /
			own.length;
		const [pro] = VISION_30[role];
		// Over ten hours, so rounding to a whole score does not count.
		const hours = 20 * HALF_HOUR;
		const score = (attribute: number) =>
			visionScore(role, attribute, null, hours) / 20;
		const low = mean - (mean % 1);
		const got = score(low) + (score(low + 1) - score(low)) * (mean % 1);
		expect(got / pro).toBeGreaterThan(0.99);
		expect(got / pro).toBeLessThan(1.01);
	});
});

describe("wards from the vision score (plan 42, P1, #1374)", () => {
	it("are the pros' wards per vision point of the role", () => {
		// 60 × 0.4744, 0.1142 and 0.1173; 25 × 0.3288, 0.1364 and 0.1054.
		expect(wardsOf("support", 60)).toEqual({
			wardsPlaced: 28,
			wardsCleared: 7,
			controlWards: 7,
		});
		expect(wardsOf("top", 25)).toEqual({
			wardsPlaced: 8,
			wardsCleared: 3,
			controlWards: 3,
		});
	});

	it("round a half to the even ward", () => {
		// 625 × 0.3288 = 205.5 and 625 × 0.4744 = 296.5.
		expect(wardsOf("top", 625).wardsPlaced).toBe(206);
		expect(wardsOf("support", 625).wardsPlaced).toBe(296);
	});

	it("are none without vision", () => {
		for (const role of ROLES)
			expect(wardsOf(role, 0)).toEqual({
				wardsPlaced: 0,
				wardsCleared: 0,
				controlWards: 0,
			});
	});
});
