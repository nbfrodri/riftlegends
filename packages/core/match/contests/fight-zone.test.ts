import { describe, expect, it } from "vitest";
import timelines from "../../content/real/timelines.json";
import { SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { fightZone } from "./fight-zone";

const DRAWS = 40_000;
/** The percent of fights at `second` of the game played in each zone. */
function shares(second: number) {
	const rng = createRng(deriveSeed(1, SCOPES.match, 1));
	const played = new Map<string, number>();
	for (let i = 0; i < DRAWS; i++) {
		const zone = fightZone(rng, second);
		played.set(zone, (played.get(zone) ?? 0) + 100 / DRAWS);
	}
	return played;
}

describe("where a fight is played", () => {
	// Before 14:00, the pros' 30.2 % of plan 45, E5.
	const late = timelines.bands.k10.zones.bp / 100;
	it.each([
		[5, 30.2],
		[13, 30.2],
		[14, late],
		[19, late],
		[20, late],
		[35, late],
	])(
		"at minute %i, in the jungle as often as the pros, %f percent, and the rest at the pits (#1898)",
		(minute, jungle) => {
			const zones = shares(minute * 60);
			const quadrant = jungle / 4;
			// 0.8 is over three standard errors of these draws.
			for (const zone of ["blue-top", "blue-bot", "red-top", "red-bot"]) {
				const share = zones.get(`jungle-${zone}`) ?? 0;
				expect(share).toBeGreaterThan(quadrant - 0.8);
				expect(share).toBeLessThan(quadrant + 0.8);
			}
			for (const zone of ["dragon-pit", "baron-pit"]) {
				const share = zones.get(zone) ?? 0;
				expect(share).toBeGreaterThan(50 - 2 * quadrant - 0.8);
				expect(share).toBeLessThan(50 - 2 * quadrant + 0.8);
			}
		},
	);
});
