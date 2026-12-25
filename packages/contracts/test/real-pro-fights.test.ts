import { describe, expect, it } from "vitest";
import { realProFightsSchema } from "../draft/real-pro-fights";

/** A score table: one row per deaths of the side that lost more, 1 to 5. */
const table = (n: number) => [
	[0, n],
	[n, n, n],
	[n, n, n, n],
	[n, n, n, n, n],
	[n, n, n, n, n, n],
];

const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	scores: [table(4), table(7)],
	rate: [
		[4, 600],
		[5, 500],
		[6, 400],
	],
};

describe("realProFightsSchema", () => {
	it("accepts the scores of the fights of two or more deaths from 14:00 and from 25:00 (#1471)", () => {
		expect(realProFightsSchema.parse(file)).toEqual(file);
	});

	it("keeps two phases of five rows, each as long as its deaths plus one", () => {
		for (const scores of [
			[table(4)],
			[table(4), table(4).slice(0, 4)],
			[table(4), table(4).map((row) => row.slice(1))],
			[table(4), table(-1)],
		])
			expect(() => realProFightsSchema.parse({ ...file, scores })).toThrow();
	});

	it("has no 1–0: a fight leaves two or more dead", () => {
		const single = table(4);
		(single[0] as number[])[0] = 3;
		expect(() =>
			realProFightsSchema.parse({ ...file, scores: [single, table(4)] }),
		).toThrow();
	});

	it("counts the fights and the seconds of three spans, each with some of both (#2005)", () => {
		for (const rate of [
			file.rate.slice(1),
			file.rate.map(([fights]) => [fights]),
			file.rate.map(([fights]) => [fights, 0]),
			file.rate.map(([, seconds]) => [0, seconds]),
		])
			expect(() => realProFightsSchema.parse({ ...file, rate })).toThrow();
	});
});
