import { expect, test } from "vitest";
import { lineOf } from "../src/renderer/careers/news/season-line";

// #2044: the line of the season has a place for every week of the year, those
// to come too, in groups by month.

const week = (at: number, weight: number) => ({
	week: at,
	monday: -3 + 7 * at,
	weight,
});

test("has a place for every week of the year", () => {
	const line = lineOf({ year: 2026, weeks: [week(0, 0), week(1, 6)] });
	expect(line).toHaveLength(53);
	expect(line.map(({ week }) => week)).toEqual(line.map((_, at) => at));
	expect(line.filter(({ isOver }) => isOver)).toHaveLength(2);
	expect(line.at(-1)).toMatchObject({ monday: 361, isOver: false });
});

test("tells the weeks a career did not play from its quiet ones", () => {
	const line = lineOf({ year: 2026, weeks: [week(2, 0)] });
	expect(line.slice(0, 3).map(({ isOver }) => isOver)).toEqual([
		false,
		false,
		true,
	]);
});

test("a week in between without a match is over, and as low as a quiet one", () => {
	const weeks = [week(0, 0), week(3, 4)];
	const [quiet, gap, , , next] = lineOf({ year: 2026, weeks });
	expect(gap).toMatchObject({ isOver: false, height: quiet?.height });
	expect(next?.height).toBeLessThan(quiet?.height ?? 0);
});

test("the busiest week is the tallest, and any with news stands out", () => {
	const weeks = [week(0, 0), week(1, 1), week(2, 12)];
	const [quiet, little, busy, next] = lineOf({ year: 2026, weeks }).map(
		({ height }) => height,
	) as [number, number, number, number];
	expect(busy).toBe(100);
	expect(little).toBeGreaterThan(quiet);
	expect(quiet).toBeGreaterThanOrEqual(next);
});

test("starts a group with each month", () => {
	const starts = lineOf({ year: 2026, weeks: [week(0, 0)] }).filter(
		({ isMonthStart }) => isMonthStart,
	);
	// 29 December opens the year; then the first Monday of each month but January.
	expect(starts.map(({ week }) => week)).toEqual([
		1, 5, 9, 14, 18, 22, 27, 31, 36, 40, 44, 49,
	]);
});
