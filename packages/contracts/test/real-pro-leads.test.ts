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
const defenders = [
	[114, 148],
	[25, 59, 89],
	[6, 11, 23, 27],
	[0, 0, 1, 2, 3],
];
const closed = (shares: unknown, perSecondBp = 10_650) => ({
	closings: { shares, perSecondBp },
});
const gold = { levelBp: 5000, perPercentBp: 12_000 };
const share = [30, 100];
const picks = {
	first: [share, share, share, share, share],
	later: [share, share],
	seconds: [5, 10, 30, 40, 15, 5],
	gold: { first: gold, later: gold },
	junglerBp: 33_000,
};
const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	closings: { shares: [cells, cells], perSecondBp: 10_650 },
	closingDefenders: defenders,
	firstInhibitors: rates,
	innerTowers: { even: spans, numbers: spans },
	baronAfterFight: { levelBp: 9100, perPercentBp: 10_390 },
	baronAfterPick: picks,
	elder: 7760,
};

describe("realProLeadsSchema (#2073)", () => {
	it("accepts what the pros do with what they have won", () => {
		expect(realProLeadsSchema.parse(file)).toEqual(file);
	});

	it.each([
		["one span of closings", closed([cells])],
		["three lanes of closings", closed([cells, [byLanes.slice(1)]])],
		["a share over one", closed([cells, [[...byLanes, 10_001]]])],
		["more time, fewer closings", closed([cells, cells], 9999)],
		[
			"three deaths of two defenders",
			{ closingDefenders: [defenders[0], [1, 2, 3, 4], ...defenders.slice(2)] },
		],
		[
			"no closing against a defender",
			{ closingDefenders: [[0, 0], ...defenders.slice(1)] },
		],
		["an inhibitor rate without seconds", { firstInhibitors: [[1, 0]] }],
		[
			"three spans of inner towers",
			{ innerTowers: { even: spans, numbers: rates } },
		],
		[
			"less gold, more barons",
			{ baronAfterFight: { levelBp: 1, perPercentBp: 9000 } },
		],
		[
			"a span of picks without kills",
			{ baronAfterPick: { ...picks, later: [share, [0, 0]] } },
		],
		[
			"picks without a second",
			{ baronAfterPick: { ...picks, seconds: [0, 0, 0, 0, 0, 0] } },
		],
		[
			"a jungler up who invites them",
			{ baronAfterPick: { ...picks, junglerBp: 9999 } },
		],
		["an elder that hurts", { elder: -1 }],
	])("rejects %s", (_, wrong) => {
		expect(() => realProLeadsSchema.parse({ ...file, ...wrong })).toThrow();
	});
});
