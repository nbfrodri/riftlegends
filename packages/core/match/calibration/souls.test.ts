import { DRAKES } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { matchSetup } from "../fixtures/setup";
import { createMatch } from "../state";
import { soulRates, soulResult } from "./souls";

// K36 (plan 35, #911): the win rate of the team with each soul.
it("K36 · a game's soul is the last dragon of the side with four, won or lost with it", () => {
	const start = createMatch(matchSetup());
	const drakes = ["ocean", "cloud", "hextech", "hextech"] as const;
	const red = { ...start.red, drakes };
	const ended = { ...start, red, winner: "red" as const };
	expect(soulResult(ended)).toEqual({ drake: "hextech", won: true });
	expect(soulResult({ ...ended, winner: "blue" })).toEqual({
		drake: "hextech",
		won: false,
	});
	const three = { ...red, drakes: drakes.slice(0, 3) };
	expect(soulResult({ ...ended, red: three })).toBeUndefined();
});

it("K36 · each type has its own count and win rate", () => {
	const rates = soulRates([
		{ drake: "ocean", won: true },
		{ drake: "ocean", won: false },
		{ drake: "cloud", won: true },
	]);
	expect(rates.map(({ drake }) => drake)).toEqual(DRAKES);
	expect(rates).toContainEqual({ drake: "ocean", count: 2, rate: 50 });
	expect(rates).toContainEqual({ drake: "cloud", count: 1, rate: 100 });
});
