import {
	PLAYER_PERSONALITIES,
	PLAYER_PERSONALITY_IDS,
	type PlayerPersonality,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it, test } from "vitest";
import { type Fixed, fromInt, mul, SCALE } from "../math/fixed";
import { max, min } from "../math/int";
import {
	type RetirementInput,
	retirementChance,
	retirementWarning,
	retires,
} from "./retirement";
import {
	chanceOf,
	lineOf,
	multiplierOf,
	player,
	players,
	SEASON,
	won,
} from "./retirement.fixtures";

/** With `low` and `high` in order, the chance never goes down. */
function neverLowers<K extends "age" | "yearsFree">(
	key: K,
	least: number,
	most: number,
) {
	return fc.assert(
		fc.property(
			players,
			fc.integer({ min: least, max: most }),
			fc.integer({ min: least, max: most }),
			(input, a, b) => {
				const free = { ...input, untilSeason: null };
				expect(
					chanceOf({ ...free, [key]: max(a, b) }).chance,
				).toBeGreaterThanOrEqual(
					chanceOf({ ...free, [key]: min(a, b) }).chance,
				);
			},
		),
	);
}
function neverRaises(key: "level" | "workEthic") {
	return fc.assert(
		fc.property(
			players,
			fc.integer({ min: 0, max: 100 }),
			fc.integer({ min: 0, max: 100 }),
			(input, a, b) => {
				expect(
					chanceOf({ ...input, [key]: max(a, b) }).chance,
				).toBeLessThanOrEqual(chanceOf({ ...input, [key]: min(a, b) }).chance);
			},
		),
	);
}

describe("R1: age", () => {
	it("more age never lowers the chance", () => neverLowers("age", 16, 40));

	test.each([
		[17, 100],
		[21, 100],
		[22, 200],
		[23, 200],
		[24, 400],
		[25, 600],
		[26, 900],
		[27, 1_300],
		[28, 1_800],
		[29, 2_400],
		[30, 3_000],
		[31, 3_800],
		[32, 5_000],
		[40, 5_000],
	])("at %i the base is %i", (age, base) => {
		expect(chanceOf({ age })).toEqual({
			chance: base,
			lines: [{ factor: "age", multiplier: base, points: base }],
		});
	});

	it("reads the effective age: own peak and role", () => {
		expect(chanceOf({ age: 28, peak: 2 }).chance).toBe(900);
		expect(chanceOf({ age: 28, peak: -2 }).chance).toBe(3_000);
		expect(chanceOf({ age: 28, role: "support" }).chance).toBe(1_300);
	});
});

describe("R2: years without a team, level and work ethic", () => {
	it("more years without a team never lower it", () =>
		neverLowers("yearsFree", 0, 8));
	it("a higher level never raises it", () => neverRaises("level"));
	it("more work ethic never raises it", () => neverRaises("workEthic"));

	test.each([
		[0, SCALE],
		[1, SCALE],
		[2, 15_000],
		[3, 25_000],
		[4, 40_000],
		[9, 40_000],
	])("%i years without a team: %i", (yearsFree, multiplier) => {
		expect(
			multiplierOf({ age: 28, untilSeason: null, yearsFree }, "yearsFree"),
		).toBe(multiplier);
	});

	test.each([
		[71, 15_000],
		[72, SCALE],
		[80, SCALE],
		[81, 5_000],
	])("level %i in a league of 76: %i", (level, multiplier) => {
		expect(multiplierOf({ level }, "level")).toBe(multiplier);
	});

	test.each([
		[0, 12_500],
		[70, SCALE],
		[100, 7_500],
	])("work ethic %i: %i", (workEthic, multiplier) => {
		expect(multiplierOf({ workEthic }, "workEthic")).toBe(multiplier);
	});
});

describe("R3: personality", () => {
	it("two equal players without honours differ only in its line", async () => {
		const multipliers = (
			input: RetirementInput,
			personality: PlayerPersonality,
		) =>
			chanceOf({
				...input,
				personality,
				titles: [],
				lostFinals: [],
				popularity: 0 as Fixed,
			})
				.lines.filter(({ factor }) => factor !== "personality")
				.map((line) => ("multiplier" in line ? line.multiplier : line.factor))
				.filter((line) => line !== "cap");
		await fc.assert(
			fc.property(
				players,
				fc.constantFrom(...PLAYER_PERSONALITY_IDS),
				(input, personality) => {
					expect(multipliers(input, personality)).toEqual(
						multipliers(input, "balanced"),
					);
				},
			),
		);
	});

	it("reads its own row of the catalog, not the offer weights (plan 49, X2)", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 5_000, max: 15_000 }),
				fc.integer({ min: 1, max: 100 }),
				(retirement, money) => {
					const { weights } = PLAYER_PERSONALITIES.loyal;
					const found = retirementChance(
						{ ...player, age: 32, personality: "loyal" },
						{
							...PLAYER_PERSONALITIES,
							loyal: {
								weights: { ...weights, money },
								effects: { ...PLAYER_PERSONALITIES.loyal.effects, retirement },
							},
						},
					);
					expect(found?.chance).toBe(mul(5_000 as Fixed, retirement as Fixed));
				},
			),
		);
	});

	it("tells whose personality it is, and nothing when it is neutral (plan 49, X4)", () => {
		expect(lineOf({ personality: "competitor" }, "personality")).toEqual({
			factor: "personality",
			personality: "competitor",
			multiplier: 7_500,
			points: -150,
		});
		expect(lineOf({ personality: "balanced" }, "personality")).toBeUndefined();
		expect(lineOf({ personality: "homebody" }, "personality")).toBeUndefined();
	});
});

describe("R4: who is looked at", () => {
	it("never a player under contract", async () => {
		await fc.assert(
			fc.property(players, fc.integer({ min: 1, max: 5 }), (input, left) => {
				const signed = { ...input, untilSeason: SEASON + left };
				expect(retirementChance(signed)).toBeUndefined();
				expect(retirementWarning(signed)).toBeUndefined();
			}),
		);
	});

	it("a contract that ends this season, and a free agent", () => {
		expect(retirementChance(player)).toBeDefined();
		expect(retirementChance({ ...player, untilSeason: null })).toBeDefined();
	});
});

describe("R5: the draw", () => {
	const draws = (seed: number, season: number, chance = 5_000 as Fixed) =>
		Array.from({ length: 64 }, (_, i) =>
			retires({ careerSeed: seed, season, player: `player-${i}` }, chance),
		);

	it("is the same for the same career, season and player, and moves with each", () => {
		expect(draws(7, SEASON)).toEqual(draws(7, SEASON));
		expect(draws(8, SEASON)).not.toEqual(draws(7, SEASON));
		expect(draws(7, SEASON + 1)).not.toEqual(draws(7, SEASON));
		expect(new Set(draws(7, SEASON)).size).toBe(2);
	});

	it("gives the same list on every machine", () => {
		expect(
			draws(7, SEASON)
				.slice(0, 16)
				.map((out) => (out ? "x" : "."))
				.join(""),
		).toBe("x.x.x....x..xx.x");
	});

	it("never happens at 0, always at 1, and a higher chance keeps who retired", () => {
		expect(draws(7, SEASON, 0 as Fixed)).not.toContain(true);
		expect(draws(7, SEASON, SCALE as Fixed)).not.toContain(false);
		const more = draws(7, SEASON, 7_500 as Fixed);
		draws(7, SEASON).forEach((out, i) => {
			if (out) expect(more[i]).toBe(true);
		});
	});

	it("comes out as often as its chance", () => {
		const out = Array.from({ length: 10_000 }, (_, i) =>
			retires(
				{ careerSeed: 7, season: SEASON, player: `p${i}` },
				2_500 as Fixed,
			),
		).filter(Boolean).length;
		expect(out).toBeGreaterThan(2_300);
		expect(out).toBeLessThan(2_700);
	});
});

describe("R6: the breakdown", () => {
	it("multiplies into the chance and adds up to it, within 0 and the cap", async () => {
		await fc.assert(
			fc.property(players, (input) => {
				const { chance, lines } = chanceOf(input);
				expect(Number.isSafeInteger(chance)).toBe(true);
				expect(chance).toBeGreaterThanOrEqual(0);
				expect(chance).toBeLessThanOrEqual(9_500);
				expect(lines.reduce((sum, { points }) => sum + points, 0)).toBe(chance);
				const product = lines.reduce(
					(value, line) =>
						"multiplier" in line ? mul(value, line.multiplier) : value,
					SCALE as Fixed,
				);
				expect(chance).toBe(min(product, 9_500));
				expect(lines.some(({ factor }) => factor === "cap")).toBe(
					product > 9_500,
				);
			}),
			{ numRuns: 500 },
		);
	});

	it("stops at the cap with everything at its highest", () => {
		const { chance, lines } = chanceOf({
			age: 36,
			level: 60,
			workEthic: 0,
			personality: "ambitious",
			untilSeason: null,
			yearsFree: 6,
		});
		expect(chance).toBe(9_500);
		expect(lines.map(({ factor }) => factor)).toEqual([
			"age",
			"level",
			"yearsFree",
			"personality",
			"workEthic",
			"cap",
		]);
		// 50 % × 1.5 × 4 × 1.15 × 1.25 = 431.25 %
		expect(lines.at(-1)).toEqual({ factor: "cap", points: 9_500 - 43_125 });
	});

	it("gives the example of the plan", () => {
		const veteran = {
			role: "bot",
			age: 29,
			level: 73,
			untilSeason: null,
			yearsFree: 2,
			personality: "competitor",
		} as const;
		expect(chanceOf(veteran).chance).toBe(2_700);
		expect(chanceOf({ ...veteran, titles: [won("worlds")] }).chance).toBe(
			1_890,
		);
	});

	it("streaming holds back only a popular free agent", () => {
		const free = { age: 28, untilSeason: null, yearsFree: 1 } as const;
		const popular = fromInt(12);
		expect(multiplierOf({ ...free, popularity: popular }, "streaming")).toBe(
			7_000,
		);
		expect(
			multiplierOf(
				{ ...free, popularity: (popular - 1) as Fixed },
				"streaming",
			),
		).toBe(SCALE);
		expect(multiplierOf({ age: 28, popularity: popular }, "streaming")).toBe(
			SCALE,
		);
	});
});

describe("R7: the first year without a team", () => {
	const free = { untilSeason: null, workEthic: 0, level: 50 } as const;

	test.each([0, 1])("nobody under 27 retires, with %i years", (yearsFree) => {
		// An early peak: his effective age is 28.
		const { chance, lines } = chanceOf({
			...free,
			yearsFree,
			age: 26,
			peak: -2,
		});
		expect(chance).toBe(0);
		expect(lines.at(-1)).toEqual({
			factor: "firstYearFree",
			multiplier: 0,
			points: -3_375,
		});
	});

	it("from 27, or in the second year, he can", () => {
		expect(chanceOf({ ...free, yearsFree: 1, age: 27 }).chance).toBeGreaterThan(
			0,
		);
		expect(chanceOf({ ...free, yearsFree: 2, age: 26 }).chance).toBeGreaterThan(
			0,
		);
	});
});

describe("R8: «Se plantea retirarse»", () => {
	it("warns from 25 % at the close, with what weighs the most first", () => {
		expect(retirementWarning({ ...player, age: 29 })).toBeUndefined();
		expect(
			retirementWarning({ ...player, age: 31, level: 70 })?.map(
				({ factor }) => factor,
			),
		).toEqual(["age", "level"]);
	});

	it("warns exactly when the chance reaches the threshold, only of what raises it", async () => {
		await fc.assert(
			fc.property(players, (input) => {
				const ending = { ...input, untilSeason: SEASON, yearsFree: 0 };
				const { chance, lines } = chanceOf(ending);
				const reasons = retirementWarning(ending);
				expect(reasons !== undefined).toBe(chance >= 2_500);
				for (const reason of reasons ?? []) {
					expect(lines).toContainEqual(reason);
					expect(reason.points).toBeGreaterThan(0);
				}
				expect(reasons?.length ?? 1).toBeLessThanOrEqual(2);
			}),
			{ numRuns: 500 },
		);
	});

	it("goes away when he renews, and is not for free agents", () => {
		const old = { ...player, age: 33 };
		expect(retirementWarning(old)).toBeDefined();
		expect(
			retirementWarning({ ...old, untilSeason: SEASON + 1 }),
		).toBeUndefined();
		expect(retirementWarning({ ...old, untilSeason: null })).toBeUndefined();
	});
});
