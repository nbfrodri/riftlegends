import { describe, expect, it } from "vitest";
import { realProBaronsSchema } from "../draft/real-pro-barons";

const span = { taken: 20, upSeconds: 60_000, perMinuteBp: 198 };
const rates = { first: [span, span, span, span, span], later: [span, span] };
const leads = [
	[5, 50],
	[40, 110],
	[60, 100],
];
const gold = { levelBp: 7500, perPercentBp: 11_400 };
const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	quiet: rates,
	picked: rates,
	fights: { first: [leads, leads, leads, leads, leads], later: leads },
	sameTeam: [40, 60],
	gold: {
		picked: { first: gold, later: gold },
		quiet: { first: 2500, later: 3900 },
	},
	holder: { edge: 9500, perPercent: 1300 },
};

describe("realProBaronsSchema (#2005)", () => {
	it("accepts how the pros take the baron", () => {
		expect(realProBaronsSchema.parse(file)).toEqual(file);
	});

	it.each([
		["a span missing", { quiet: { ...rates, first: rates.first.slice(1) } }],
		[
			"a chance above 10,000",
			{ picked: { ...rates, later: [span, { ...span, perMinuteBp: 10_001 }] } },
		],
		["more second barons of a team than games", { sameTeam: [61, 60] }],
		["a lead missing", { fights: { ...file.fights, later: leads.slice(1) } }],
		[
			"a cell without fights",
			{ fights: { ...file.fights, later: [[0, 0], ...leads.slice(1)] } },
		],
		[
			"more barons than fights",
			{ fights: { ...file.fights, later: [[6, 5], ...leads.slice(1)] } },
		],
		[
			"gold that makes them go less often",
			{
				gold: {
					...file.gold,
					picked: { first: gold, later: { ...gold, perPercentBp: 9999 } },
				},
			},
		],
		["the holder's gold missing", { holder: { edge: 9500 } }],
		["a slope missing", { gold: { ...file.gold, quiet: { first: 2500 } } }],
	])("rejects %s", (_, wrong) => {
		expect(() => realProBaronsSchema.parse({ ...file, ...wrong })).toThrow();
	});
});
