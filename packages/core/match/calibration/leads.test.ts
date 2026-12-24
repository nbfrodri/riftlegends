import { describe, expect, it } from "vitest";
import { leadSample } from "./leads";
import { sample } from "./scenarios";

// K16 and K35's second barons on 12,000 games (#1548, user 15-12; #1982, user
// 24-12): the games past the first 4,000 are played in parts, each its own
// test under the default time limit.
describe("K16 and K35 · the winner's lead and the barons, played in parts", () => {
	it("covers its seeds in parts of the given size", () => {
		const { parts } = leadSample("control", 10, 25, 6);
		expect(parts.map(({ from, to }) => [from, to])).toEqual([
			[10, 16],
			[16, 22],
			[22, 25],
		]);
	});

	it("gives each game's length, the winner's gold lead and its barons, as the full sample", () => {
		const { parts, games } = leadSample("real", 4000, 4004, 2);
		for (const part of parts) part.games();
		const full = sample(4, 0, "real", 4000).map((g) => ({
			minutes: g.minutes,
			lead:
				g.finalGold[g.winner] -
				g.finalGold[g.winner === "blue" ? "red" : "blue"],
			objectives: { barons: g.objectives.barons },
		}));
		expect(games()).toEqual(full);
	});
});
