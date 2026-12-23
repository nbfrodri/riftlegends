import { ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import players from "../content/real/players.json";
import { VISION_30 } from "./calibration/pro-bands";
import { visionScore } from "./vision";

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
