import { beforeAll, describe, expect, it } from "vitest";
import { type Drafter, gamesWon } from "./coach-duel";

// What drafting well is worth between teams that are equal in all but their
// pools (#2256). 10,000 games each: a standard error of about 0.5 points.
const PAIRS = 1_000;
const GAMES = 5;
// Played in hooks of 125 pairs: a slow machine never nears the limit of one.
const BLOCK = 125;

const coach = (coachRating: number): Drafter => ({
	coach: { personality: "balanced", coachRating },
});
const average = coach(30);
const strong = coach(45);

/** The share of its games that `one` wins against an average coach, in percent. */
function shareWon(one: Drafter) {
	let wins = 0;
	for (let from = 0; from < PAIRS; from += BLOCK)
		beforeAll(() => {
			wins += gamesWon(one, average, { from, pairs: BLOCK, games: GAMES });
		}, 300_000);
	return () => (100 * wins) / (2 * PAIRS * GAMES);
}

describe("a strong coach against an average one (#2256)", () => {
	const won = shareWon(strong);

	it("wins 3 to 5 more games of 100", () => {
		expect(won()).toBeGreaterThanOrEqual(53);
		expect(won()).toBeLessThanOrEqual(55);
	});
});

describe("the first advice of a good assistant (#2256)", () => {
	const won = shareWon({ ...average, advisor: strong.coach });

	it("wins an average coach 2 more games of 100 or more", () => {
		expect(won()).toBeGreaterThanOrEqual(52);
	});
});
