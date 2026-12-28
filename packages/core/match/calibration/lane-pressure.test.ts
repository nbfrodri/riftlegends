import { describe, expect, it } from "vitest";
import { lanePressureRow } from "./lane-pressure";

describe("K31: the wins of a mid who presses his lane much more", () => {
	/** 100 pairs in which `won` more are won with the higher pressure. */
	const pairs = (won: number) =>
		Array.from({ length: 100 }, (_, i) => ({
			win: i < won ? 1 : 0,
			gold: 300,
			sameFirst: true,
		}));

	it("reads the points more of games his team wins", () => {
		expect(lanePressureRow(pairs(5))).toEqual({
			band: "K31 the mid with lane pressure 80 instead of 40, pp more games won",
			measured: "5.0",
			limit: "1 to 6",
			holds: true,
		});
	});

	it.each([
		[0, false],
		[1, true],
		[6, true],
		[7, false],
	])("with %i pp more, holds: %s", (won, holds) => {
		expect(lanePressureRow(pairs(won)).holds).toBe(holds);
	});
});
