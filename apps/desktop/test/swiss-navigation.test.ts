import { expect, test } from "vitest";
import {
	layoutSwiss,
	swissNeighbour,
} from "../src/renderer/competition/swiss/swiss-layout";

const card = (key: string, y: number) => ({ key, y });
// Column 0 has two series, column 1 none, column 2 three.
const columns = [
	[card("a0", 10), card("a1", 60)],
	[],
	[card("c0", 5), card("c1", 55), card("c2", 100)],
];

test("up and down move inside the column and stop at its ends", () => {
	expect(swissNeighbour(columns, 0, "a0", "down")).toBe("a1");
	expect(swissNeighbour(columns, 0, "a1", "up")).toBe("a0");
	expect(swissNeighbour(columns, 0, "a0", "up")).toBe("a0");
	expect(swissNeighbour(columns, 0, "a1", "down")).toBe("a1");
});

test("left and right jump to the nearest card by height, skipping empty columns", () => {
	expect(swissNeighbour(columns, 0, "a0", "right")).toBe("c0");
	expect(swissNeighbour(columns, 0, "a1", "right")).toBe("c1");
	expect(swissNeighbour(columns, 2, "c2", "left")).toBe("a1");
});

test("left and right stay put when no column has series that way", () => {
	expect(swissNeighbour(columns, 0, "a0", "left")).toBe("a0");
	expect(swissNeighbour(columns, 2, "c0", "right")).toBe("c0");
});

test("an unknown card has no neighbour", () => {
	expect(swissNeighbour(columns, 0, "zz", "down")).toBeUndefined();
});

test("a single unpaired round centres its pool between the two outcome boxes", () => {
	const layout = layoutSwiss(
		{ wins: 1, losses: 1, totalRounds: 1, rounds: [], teams: [] },
		100,
	);
	expect(layout).toMatchObject({
		width: 232,
		height: 132,
		columns: [
			{ x: 0, pools: [{ id: "1:0-0", y: 46, height: 64 }] },
			{
				x: 132,
				round: null,
				boxes: [
					{ id: "2:qualified", y: 24 },
					{ id: "2:eliminated", y: 86 },
				],
			},
		],
	});
});
