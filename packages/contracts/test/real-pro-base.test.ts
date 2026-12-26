import { describe, expect, it } from "vitest";
import { realProBaseSchema } from "../draft/real-pro-base";

const rates = [
	[70, 58_000],
	[200, 53_000],
	[280, 33_000],
];
const byBuff = { alone: [40, 80], buffed: [70, 170] };

const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	outerWithoutReach: rates,
	baseWithoutReach: { turrets: rates, followed: [99, 227] },
	baronSieges: { even: rates, numbers: rates },
	baronTowers: {
		outer: [440, 43_000],
		inner: rates,
		innerBySpan: { even: rates, numbers: rates },
		afterFight: [
			[137, 174],
			[112, 217],
			[68, 370],
		],
		second: [
			[56, 137],
			[19, 112],
		],
	},
	nexusSieges: {
		starts: { alone: rates, buffed: rates },
		fights: byBuff,
		won: byBuff,
		quiet: byBuff,
		numbers: { long: [900, 920], short: [400, 500] },
	},
	pits: { baron: [10, 9_000], elderOpen: [8, 3_000], elderShut: [46, 3_000] },
	stolenBarons: [6, 240],
};

describe("realProBaseSchema (#1951)", () => {
	it("accepts how the pros siege the base", () => {
		expect(realProBaseSchema.parse(file)).toEqual(file);
	});

	it.each([
		["two lanes only", rates.slice(0, 2)],
		["a rate without seconds", [[1, 0], ...rates.slice(1)]],
		["a rate of nothing", [[0, 900], ...rates.slice(1)]],
		["a negative count", [[-1, 900], ...rates.slice(1)]],
	])("rejects %s", (_, bad) => {
		for (const wrong of [
			{ outerWithoutReach: bad },
			{ baronSieges: { even: bad, numbers: rates } },
			{ baronSieges: { even: rates, numbers: bad } },
			{ baronTowers: { ...file.baronTowers, inner: bad } },
			{ baseWithoutReach: { turrets: bad, followed: [99, 227] } },
			{
				nexusSieges: {
					...file.nexusSieges,
					starts: { alone: rates, buffed: bad },
				},
			},
		])
			expect(() => realProBaseSchema.parse({ ...file, ...wrong })).toThrow();
	});

	it("rejects a share of none or larger than its whole", () => {
		for (const bad of [
			[0, 0],
			[4, 3],
		]) {
			expect(() =>
				realProBaseSchema.parse({ ...file, stolenBarons: bad }),
			).toThrow();
			expect(() =>
				realProBaseSchema.parse({
					...file,
					baronTowers: { ...file.baronTowers, second: [bad, [19, 112]] },
				}),
			).toThrow();
			for (const part of ["fights", "won", "quiet"] as const)
				expect(() =>
					realProBaseSchema.parse({
						...file,
						nexusSieges: {
							...file.nexusSieges,
							[part]: { ...byBuff, alone: bad },
						},
					}),
				).toThrow();
		}
	});
});
