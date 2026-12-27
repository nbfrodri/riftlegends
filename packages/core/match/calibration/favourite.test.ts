import { describe, expect, it } from "vitest";
import { favouriteRow } from "./favourite";

describe("K1: the side with an edge", () => {
	const won = (blue: number, games: number) =>
		Array.from(
			{ length: games },
			(_, i) => ({ winner: i < blue ? "blue" : "red" }) as const,
		);

	it("reads the share of games of the favourite, which is blue", () => {
		expect(favouriteRow("control", won(7, 10))).toEqual({
			band: "K1 the side with +10 in control, % of games won",
			measured: "70.0",
			limit: "60 to 78",
			holds: true,
		});
	});

	it.each([
		["control", 59, false],
		["control", 60, true],
		["packaged", 78, true],
		["real-champions", 79, false],
		["real", 75, true],
		["real", 76, false],
	])("in %s, with %i % of the games, holds: %s", (pool, blue, holds) => {
		expect(favouriteRow(pool, won(blue, 100)).holds).toBe(holds);
	});
});
