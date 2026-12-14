import { describe, expect, it } from "vitest";
import { realProChampionsSchema } from "../draft/real-pro-champions";

const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	mobility: {
		from: 7,
		picks: {
			top: [1600, 1800],
			mid: [2000, 1400],
			bot: [2700, 700],
			support: [2500, 900],
		},
		gank: 8600,
		dive: 8700,
		towerGank: 9000,
		towerOther: 8500,
	},
	melee: { picks: [2200, 1200], fight: 13800 },
};

describe("realProChampionsSchema (#1548)", () => {
	it("accepts the deaths by mobility and the melee supports'", () => {
		expect(realProChampionsSchema.parse(file)).toEqual(file);
	});

	it("rejects a mobility cut off the scale, negative counts and missing roles", () => {
		const bad = [
			{ ...file, mobility: { ...file.mobility, from: 11 } },
			{ ...file, mobility: { ...file.mobility, gank: -1 } },
			{
				...file,
				mobility: { ...file.mobility, picks: { top: [1, 1] } },
			},
			{ ...file, melee: { picks: [1], fight: 10_000 } },
			{ ...file, extra: 1 },
		];
		for (const each of bad)
			expect(() => realProChampionsSchema.parse(each)).toThrow();
	});
});
