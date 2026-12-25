import * as fc from "fast-check";
import { expect, it } from "vitest";
import { countedSeasons, REAL_YEARS_CAP } from "./club-years";

// How many seasons at his club tie a player to it (plan 17, #2052).

const seasons = fc.nat({ max: 30 });

it("a player with real years at his club is more tied to it than a newcomer", async () => {
	await fc.assert(
		fc.property(seasons, seasons, (before, inCareer) => {
			expect(countedSeasons({ before: before + 1, inCareer })).toBeGreaterThan(
				countedSeasons({ before: 0, inCareer }),
			);
		}),
	);
});

it("the real years count up to the cap, and those of the career all do", async () => {
	await fc.assert(
		fc.property(seasons, seasons, (before, inCareer) => {
			const counted = countedSeasons({ before, inCareer });
			expect(counted - inCareer).toBeLessThanOrEqual(REAL_YEARS_CAP);
			expect(counted).toBeLessThanOrEqual(before + inCareer);
			expect(countedSeasons({ before, inCareer: inCareer + 1 })).toBe(
				counted + 1,
			);
			expect(countedSeasons({ before: before + 1, inCareer })).toBe(
				before < REAL_YEARS_CAP ? counted + 1 : counted,
			);
		}),
	);
});
