import { expect, it } from "vitest";
import type { FixtureSlot } from "./calendar-fixtures";
import { matchdayOrder } from "./matchday-order";

// Each series is written as its two teams: "ab" is a against b.
const series = (id: string): FixtureSlot => ({
	id,
	teams: [null, null],
	entrants: [...id],
	after: [],
});

/** The order of `matchdays` when each day plays the series of `capacity`. */
const orderOf = (
	matchdays: readonly (readonly string[])[],
	capacity: readonly number[],
) =>
	matchdayOrder(
		matchdays.map((matchday) => matchday.map(series)),
		(day) => capacity[day] ?? 4,
		(day) => (day - (day % 7)) / 7,
	).map(({ id }) => id);

it("O1 plays first the series whose teams have played less that week", () => {
	// Only three series fit in the week: c already has one and e none.
	expect(
		orderOf(
			[
				["ab", "cd"],
				["ac", "be"],
			],
			[2, 1, 0, 0, 0, 0, 0, 1],
		),
	).toEqual(["ab", "cd", "be", "ac"]);
});

it("O2 counts again from zero each week", () => {
	expect(
		orderOf(
			[
				["ab", "cd"],
				["ac", "be"],
			],
			[2, 0, 0, 0, 0, 0, 0, 2],
		),
	).toEqual(["ab", "cd", "ac", "be"]);
});

it("O3 fills a day it shares with the matchday before, if a series can", () => {
	// c plays on the second day already, so only ab can join it.
	expect(
		orderOf(
			[
				["ab", "cd"],
				["ce", "ab"],
			],
			[1, 2, 1],
		),
	).toEqual(["ab", "cd", "ab", "ce"]);
});
