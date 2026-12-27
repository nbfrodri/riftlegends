import { describe, expect, it } from "vitest";
import { realProLeadsSchema } from "../draft/real-pro-leads";

const byLanes = [120, 560, 1450, 2680];
const cells = [byLanes, byLanes, byLanes];
const rates = [
	[70, 58_000],
	[200, 53_000],
	[280, 33_000],
];
const spans = [...rates, [90, 9000]];
const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	closings: [cells, cells],
	firstInhibitors: rates,
	innerTowers: { even: spans, numbers: spans },
	baronAfterFight: { levelBp: 9100, perPercentBp: 10_390 },
	baronAfterPick: { restBp: 8600, junglerBp: 18_100 },
	elder: 7760,
};

describe("realProLeadsSchema (#2073)", () => {
	it("accepts what the pros do with what they have won", () => {
		expect(realProLeadsSchema.parse(file)).toEqual(file);
	});

	it.each([
		["one span of closings", { closings: [cells] }],
		["three lanes of closings", { closings: [cells, [byLanes.slice(1)]] }],
		["a share over one", { closings: [cells, [[...byLanes, 10_001]]] }],
		["an inhibitor rate without seconds", { firstInhibitors: [[1, 0]] }],
		[
			"three spans of inner towers",
			{ innerTowers: { even: spans, numbers: rates } },
		],
		[
			"less gold, more barons",
			{ baronAfterFight: { levelBp: 1, perPercentBp: 9000 } },
		],
		["an elder that hurts", { elder: -1 }],
	])("rejects %s", (_, wrong) => {
		expect(() => realProLeadsSchema.parse({ ...file, ...wrong })).toThrow();
	});
});
