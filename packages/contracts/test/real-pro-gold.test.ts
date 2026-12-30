import { describe, expect, it } from "vitest";
import { realProGoldSchema } from "../draft/real-pro-gold";

const weight = { takes: 10, slope: 900 };
const spans = { until15: weight, until20: weight, from15: weight };
const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	matched: 3,
	fight: spans,
	siege: spans,
	objective: spans,
};

describe("realProGoldSchema (#1301)", () => {
	it("accepts the weight of gold by contest and span", () => {
		expect(realProGoldSchema.parse(file)).toEqual(file);
	});

	it.each(["fight", "siege", "objective"] as const)(
		"wants takes and a slope in every span of the %s",
		(contest) => {
			for (const wrong of [
				{ ...spans, until15: undefined },
				{ ...spans, until20: { ...weight, takes: 0 } },
				{ ...spans, from15: { ...weight, slope: 0 } },
			])
				expect(() =>
					realProGoldSchema.parse({ ...file, [contest]: wrong }),
				).toThrow();
		},
	);
});
