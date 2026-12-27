import { describe, expect, it } from "vitest";
import { realProPlatesSchema } from "../draft/real-pro-plates";

const lanes = () => ({
	rate: Array.from({ length: 5 }, () =>
		Array.from({ length: 5 }, () => [1, 600]),
	),
	plates: [3, 1, 1].map((groups) =>
		[5, 4, 3, 2, 1].map((left) => [
			groups,
			...Array.from({ length: left - 1 }, () => 0),
		]),
	),
});
const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	side: lanes(),
	mid: lanes(),
};

describe("realProPlatesSchema (#2028)", () => {
	it("accepts the groups of plates by span and plates off, of the side lanes and mid", () => {
		expect(realProPlatesSchema.parse(file)).toEqual(file);
	});

	it.each([
		["four spans", { ...lanes(), rate: lanes().rate.slice(1) }],
		["two spans of plates", { ...lanes(), plates: lanes().plates.slice(1) }],
		[
			"more plates than the tower has left",
			{
				...lanes(),
				plates: lanes().plates.map((span) => span.map((n) => [...n, 0])),
			},
		],
		[
			"groups with no plates to draw",
			{
				...lanes(),
				plates: lanes().plates.map((span) => span.map((n) => n.map(() => 0))),
			},
		],
	])("rejects %s", (_, side) => {
		expect(() => realProPlatesSchema.parse({ ...file, side })).toThrow();
	});
});
