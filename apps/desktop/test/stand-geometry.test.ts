import { describe, expect, test } from "vitest";
import {
	type Bowl,
	STANDS,
	standOf,
} from "../src/renderer/fans/stand-geometry";

// Plan 30, U1 (#2018): the fans of a league as one full stand, its clubs from
// the first to the last, with the figures of each in proportion to its fans.

const clubs = [800, 700, 600, 500].map((fans, index) => ({
	team: `c${index}`,
	fans: fans * 10_000,
}));
const stand = (team: string, change: number, bowl: Bowl = STANDS.big) =>
	standOf({ clubs, team, change }, bowl);
const figures = (path: string) => path.split("M").length / 2 - 0.5;

describe.each(["big", "strip"] as const)("the %s stand", (size) => {
	const bowl = STANDS[size];

	test("has a block for each club, in order, as large as its fans", () => {
		const { blocks } = stand("c1", 0, bowl);
		expect(blocks.map(({ team }) => team)).toEqual(["c0", "c1", "c2", "c3"]);
		const counts = blocks.map(({ people }) => figures(people));
		const all = counts.reduce((sum, count) => sum + count, 0);
		for (const [index, { fans }] of clubs.entries())
			expect(
				Math.abs((counts[index] ?? 0) / all - fans / 26_000_000),
			).toBeLessThan(0.02);
		expect(blocks.map(({ tone }) => tone)).toEqual([
			"light",
			"mine",
			"light",
			"dark",
		]);
	});

	test("draws whoever came or left, at least one, and nobody if none did", () => {
		expect(stand("c1", 0, bowl).edge).toBeNull();
		expect(figures(stand("c1", 1000, bowl).edge ?? "")).toBe(1);
		const some = figures(stand("c1", 1_300_000, bowl).edge ?? "");
		expect(some).toBeGreaterThan(1);
		expect(figures(stand("c1", -1_300_000, bowl).edge ?? "")).toBeCloseTo(
			some,
			-1,
		);
	});
});

test("one path for each club, however many figures: the drawing stays light", () => {
	const { blocks, edge } = stand("c0", 500_000);
	expect(blocks).toHaveLength(clubs.length);
	expect(typeof edge).toBe("string");
	const all = blocks.reduce((sum, { people }) => sum + figures(people), 0);
	expect(all).toBeGreaterThan(400);
});
