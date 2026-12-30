import { describe, expect, it } from "vitest";
import { stepAbove, stepBelow } from "./ladder";

// The steps a dilemma can move an objective by (plan 55, F1 and B4), with the
// top 6 of #2236: one that asks for the same place as another is not a step.

const split = (
	target: Parameters<typeof stepAbove>[0]["target"],
	playoffs: number,
	teams: number,
) => ({
	target,
	playoffs,
	teams,
});

describe("the steps around an objective", () => {
	it.each([
		// Eight in the playoffs: the top 6 is between the top 4 and them.
		["top4", 8, 14, "final", "top6"],
		["top6", 8, 14, "top4", "playoffs"],
		["playoffs", 8, 14, "top6", "notLast"],
		// Six in the playoffs: a top 6 is to reach them.
		["top4", 6, 10, "final", "playoffs"],
		["top6", 6, 10, "top4", "notLast"],
		["playoffs", 6, 10, "top4", "notLast"],
		// Four in the playoffs: a top 6 asks for less than them.
		["notLast", 4, 8, "top6", undefined],
		// In a league of six, nobody could miss a top 6.
		["top4", 4, 6, "final", "notLast"],
		["notLast", 4, 6, "top4", undefined],
	] as const)(
		"%s, with %i of %i in the playoffs: %s above, %s below",
		(target, playoffs, teams, above, below) => {
			const own = split(target, playoffs, teams);
			expect(stepAbove(own)?.target).toBe(above);
			expect(stepBelow(own)?.target).toBe(below);
		},
	);
});
