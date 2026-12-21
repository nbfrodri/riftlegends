import { describe, expect, it } from "vitest";
import { realProTowersSchema } from "../draft/real-pro-towers";

const spans = (falls: number) =>
	[0, 1, 2, 3, 4].map((i) => [falls + i, 60_000 + i]);

const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	laneTowers: { outer: spans(400), inner: spans(80) },
};

describe("realProTowersSchema", () => {
	it("accepts the outer and inner towers' falls and exposed seconds by span (#1478)", () => {
		expect(realProTowersSchema.parse(file)).toEqual(file);
	});
	it("keeps five spans of a fall count and its seconds", () => {
		for (const bad of [
			{ outer: spans(1).slice(0, 4), inner: spans(1) },
			{ outer: spans(1), inner: spans(1).map(([falls]) => [falls]) },
			{ outer: spans(1), inner: spans(-3) },
		])
			expect(() =>
				realProTowersSchema.parse({ ...file, laneTowers: bad }),
			).toThrow();
	});
	it("rejects a span the inner tower chance cannot divide by: no outer falls or no inner seconds", () => {
		const zero = (i: number, [falls, seconds]: number[], which: 0 | 1) =>
			which === 0
				? [i === 2 ? 0 : falls, seconds]
				: [falls, i === 2 ? 0 : seconds];
		for (const bad of [
			{ outer: spans(400).map((s, i) => zero(i, s, 0)), inner: spans(80) },
			{ outer: spans(400), inner: spans(80).map((s, i) => zero(i, s, 1)) },
		])
			expect(() =>
				realProTowersSchema.parse({ ...file, laneTowers: bad }),
			).toThrow();
		// No inner falls or no outer seconds only make the chance zero.
		const fine = {
			outer: spans(400).map((s, i) => zero(i, s, 1)),
			inner: spans(80).map((s, i) => zero(i, s, 0)),
		};
		expect(() =>
			realProTowersSchema.parse({ ...file, laneTowers: fine }),
		).not.toThrow();
	});
});
