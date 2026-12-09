import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { LANES } from "./map-state";
import { gameSecond } from "./player-state";
import { other } from "./state";

// 150 whole games with their snapshots: in the slow group (#1205), apart from
// the small cases of nexus-towers.test.ts.
describe("nothing rebuilds once the nexus has fallen (#1073)", () => {
	it("the last snapshot is the map at the second the nexus falls", () => {
		fc.assert(
			fc.property(fc.nat(1_000_000), (seed) => {
				const { events, state, snapshots } = playMatch(
					matchSetup({ seed }),
					MATCH_CONTESTS,
				);
				const nexus = events.find((e) => e.kind === "nexus");
				const last = snapshots.at(-1);
				if (!nexus || !last) throw new Error("the game has no end");
				const fell = gameSecond(nexus.minute, nexus.second);
				// The loser's nexus fell with both its nexus towers down.
				expect(last[other(nexus.side)].nexusTowers).toBe(2);
				for (const side of ["blue", "red"] as const) {
					const down = state[side].nexusTowers.filter((back) => back > fell);
					expect(last[side].nexusTowers).toBe(down.length);
					expect(last[side].nexusRespawns).toEqual(down.sort((a, b) => a - b));
					for (const lane of LANES) {
						const back = state[side].inhibitors[lane];
						expect(last[side].inhibitors[lane]).toBe(back > fell ? back : null);
					}
				}
			}),
			{ numRuns: 150 },
		);
	});
});
