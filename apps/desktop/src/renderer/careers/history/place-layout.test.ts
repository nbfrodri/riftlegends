import type { PastResult } from "@rift-legends/contracts";
import { describe, expect, test } from "vitest";
import { type ChartYear, coachSpells, placeLayout } from "./place-layout";

const honour = (tournament: string, event: PastResult["event"] = "league") => ({
	tournament,
	event,
	name: tournament,
});
const year = (at: number, more: Partial<ChartYear> = {}): ChartYear => ({
	year: at,
	place: null,
	titles: [],
	lostFinals: [],
	coach: null,
	...more,
});

describe("the places of a club, year by year", () => {
	test("a better place is higher, and a bad year fits", () => {
		const { y, floor } = placeLayout([
			year(2026, { place: 1 }),
			year(2027, { place: 10 }),
		]);
		expect(y(1)).toBeLessThan(y(2));
		expect(y(10)).toBeLessThan(floor);
	});

	test("a club that never left the top still sees a scale", () => {
		const { y, floor } = placeLayout([year(2026, { place: 1 })]);
		expect(floor - y(1)).toBeGreaterThan(90);
	});

	test("there is room for ten years at least", () => {
		expect(placeLayout([year(2026)]).columns).toBe(10);
		expect(
			placeLayout(Array.from({ length: 14 }, (_, at) => year(2026 + at)))
				.columns,
		).toBe(14);
	});

	test("the trophies stack over the place, the same ones together", () => {
		const { stacks, y, tile } = placeLayout([
			year(2027, {
				place: 1,
				titles: [honour("LCK"), honour("worlds", "worlds"), honour("LCK")],
				lostFinals: [honour("msi", "msi")],
			}),
		]);
		expect(
			stacks[0]?.map(({ tournament, count, won }) => [tournament, count, won]),
		).toEqual([
			["msi", 1, false],
			["LCK", 2, true],
			["worlds", 1, true],
		]);
		// They fit over the best place.
		expect(y(1)).toBeGreaterThan(3 * tile);
	});

	test("many trophies get smaller instead of growing the chart", () => {
		const many = ["worlds", "msi", "first-stand", "LCK", "a", "b", "c"].map(
			(id) => honour(id),
		);
		const { y, tile } = placeLayout([year(2027, { place: 1, titles: many })]);
		expect(y(1)).toBeLessThan(170);
		expect(7 * tile).toBeLessThan(y(1));
	});
});

describe("who coached, and when", () => {
	const [first, second] = [
		{ id: "a", name: "A" },
		{ id: "b", name: "B" },
	];
	test("years in a row are one spell, and a return is another", () => {
		const spells = coachSpells(
			[null, first, first, second, first].map((coach, at) =>
				year(2025 + at, { coach }),
			),
		);
		expect(spells.map(({ coach, from, to }) => [coach.id, from, to])).toEqual([
			["a", 2026, 2027],
			["b", 2028, 2028],
			["a", 2029, 2029],
		]);
	});
	test("a year without a coach breaks a spell", () => {
		expect(
			coachSpells(
				[first, null, first].map((coach, at) => year(2026 + at, { coach })),
			),
		).toHaveLength(2);
	});
});
