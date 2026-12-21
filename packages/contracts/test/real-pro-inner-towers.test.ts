import { describe, expect, it } from "vitest";
import { realProInnerTowersSchema } from "../draft/real-pro-inner-towers";

const spans = (falls: number, seconds: number) =>
	[0, 1, 2, 3].map((i) => [falls + i, seconds + i]);

const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	outerWithReach: spans(90, 5000),
	withReach: spans(40, 3000),
	withoutReach: spans(30, 60_000),
};

describe("realProInnerTowersSchema", () => {
	it("accepts the falls and exposed seconds by span from 20:00, with and without reach (#1848)", () => {
		expect(realProInnerTowersSchema.parse(file)).toEqual(file);
	});

	it("keeps four spans of a fall count and its seconds the core can divide by", () => {
		for (const bad of [
			{ withReach: spans(40, 3000).slice(1) },
			{ withoutReach: spans(-5, 3000) },
			{ outerWithReach: spans(0, 5000) },
			{ withReach: spans(40, 0) },
			{ withoutReach: spans(30, 0) },
		])
			expect(() =>
				realProInnerTowersSchema.parse({ ...file, ...bad }),
			).toThrow();
		// No inner falls or no outer seconds only make the chance zero.
		const fine = { outerWithReach: spans(90, 0), withReach: spans(0, 3000) };
		expect(() =>
			realProInnerTowersSchema.parse({ ...file, ...fine }),
		).not.toThrow();
	});
});
