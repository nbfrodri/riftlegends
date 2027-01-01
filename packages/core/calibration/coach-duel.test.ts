import { expect, it } from "vitest";
import { average, gamesWon, strong } from "./coach-duel";

// What a strong coach wins is judged on 40,000 games by `pnpm calibrate:duel`
// (#2256). Here, only that the measure itself is fair.
it("a duel between two equal coaches is even, whatever their teams", () => {
	const sample = { from: 0, pairs: 3, games: 2 };
	for (const one of [average, strong])
		expect(gamesWon(one, one, sample)).toBe(6);
});
