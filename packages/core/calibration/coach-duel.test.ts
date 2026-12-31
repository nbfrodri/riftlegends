import { describe, expect, it } from "vitest";
import { type Drafter, gamesWon } from "./coach-duel";

// What drafting well is worth between teams that are equal in all but their
// pools (#2256). 10,000 games each: a standard error of about 0.5 points.
const SAMPLE = { pairs: 1_000, games: 5 };
const coach = (coachRating: number): Drafter => ({
	coach: { personality: "balanced", coachRating },
});
const average = coach(30);
const strong = coach(45);

describe("what the draft is worth (#2256)", () => {
	it("a strong coach wins 3 to 5 more games of 100 than an average one", () => {
		const won = gamesWon(strong, average, SAMPLE);
		expect(won).toBeGreaterThanOrEqual(5_300);
		expect(won).toBeLessThanOrEqual(5_500);
	}, 600_000);

	it("the first advice of a good assistant helps an average coach", () => {
		const advised: Drafter = { ...average, advisor: strong.coach };
		expect(gamesWon(advised, average, SAMPLE)).toBeGreaterThanOrEqual(5_200);
	}, 600_000);
});
