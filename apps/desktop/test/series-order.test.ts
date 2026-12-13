import { expect, test } from "vitest";
import {
	inSeriesOrder,
	scoreText,
	seriesOrder,
	teamsInOrder,
} from "../src/renderer/series-order";

// #1499: the user's team on the left of every series it plays, for the
// whole series; any other series in its own order (A, then B).

test("the user's team goes on the left, first or second in the series", () => {
	expect(seriesOrder(["forge", "shoal"], "forge")).toEqual([0, 1]);
	expect(seriesOrder(["forge", "shoal"], "shoal")).toEqual([1, 0]);
});

test("a series the user does not play keeps its order", () => {
	expect(seriesOrder(["forge", "shoal"], "tide")).toEqual([0, 1]);
	expect(seriesOrder(["forge", "shoal"], null)).toEqual([0, 1]);
	expect(seriesOrder(["forge", "shoal"], undefined)).toEqual([0, 1]);
	// A team still to be decided is never the user's.
	expect(seriesOrder([null, "shoal"], null)).toEqual([0, 1]);
});

test("any pair that follows the series' teams is put in the same order", () => {
	expect(inSeriesOrder([2, 1], ["forge", "shoal"], "shoal")).toEqual([1, 2]);
	expect(inSeriesOrder([2, 1], ["forge", "shoal"], "forge")).toEqual([2, 1]);
});

test("the teams themselves are put left to right", () => {
	expect(teamsInOrder(["forge", "shoal"], "shoal")).toEqual(["shoal", "forge"]);
	expect(teamsInOrder(["forge", "shoal"], null)).toEqual(["forge", "shoal"]);
});

test("a score reads with an en dash between spaces", () => {
	expect(scoreText(1, 0)).toBe("1 – 0");
});
