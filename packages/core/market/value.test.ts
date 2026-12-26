import {
	MARKET_VALUE,
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
	playerContract,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { max, min } from "../math/int";
import { agePeak } from "../players/age";
import { leagueFactor } from "./factors";
import { transferTerms, withSigningBuyout } from "./transfer";
import {
	type PlayerValueInput,
	playerMarketValue,
	playerValueAtPeak,
} from "./value";

const flat = (value: number) =>
	Object.fromEntries(PLAYER_ATTRIBUTES.map((key) => [key, value])) as Record<
		PlayerAttribute,
		number
	>;

/** Attributes at 0 and 40 years old: nothing moves, so the level stays. */
function still(overrides: Partial<PlayerValueInput> = {}): PlayerValueInput {
	return {
		id: "p1",
		role: "mid",
		age: 40,
		attributes: flat(0),
		remainders: {},
		level: 85,
		league: "LCK",
		form: null,
		titles: { league: 0, international: 0 },
		awards: { leagueMvp: 0, allPro1: 0 },
		...overrides,
	};
}

test("T4, H5: a breakout season changes the clause only on renewal", () => {
	const terms = playerContract(2027).parse({
		player: "p1",
		untilSeason: 2028,
		salary: 500_000,
		estimated: [],
	});
	const initial = playerMarketValue(still(), 1);
	const signed = withSigningBuyout(terms, 2027, initial.value);
	const reopened = playerContract(2028).parse(
		JSON.parse(JSON.stringify(signed)),
	);
	expect(reopened).toEqual({ ...terms, buyout: 2_475_000 });
	const today = playerMarketValue(
		still({ level: 95, titles: { league: 0, international: 1 } }),
		1,
	);
	expect(transferTerms(reopened, 2028, today.value)).toEqual({
		price: 2_475_000,
		buyout: 2_475_000,
	});
	const renewal = withSigningBuyout(
		{ ...reopened, untilSeason: 2030 },
		2028,
		today.value,
	);
	expect(renewal.buyout).toBe(8_855_000);
	expect(reopened.buyout).toBe(2_475_000);
});

const sum = (parts: Readonly<Record<string, number>>) =>
	Object.values(parts).reduce((total, part) => total + part, 0);

const attributesArb = fc.record(
	Object.fromEntries(
		PLAYER_ATTRIBUTES.map((key) => [key, fc.integer({ min: 0, max: 100 })]),
	) as Record<PlayerAttribute, fc.Arbitrary<number>>,
);
const remaindersArb = fc.record(
	Object.fromEntries(
		PLAYER_ATTRIBUTES.map((key) => [key, fc.integer({ min: -99, max: 99 })]),
	) as Record<PlayerAttribute, fc.Arbitrary<number>>,
	{ requiredKeys: [] },
);
/** Every league with a factor, from the one that pays least. */
const LEAGUES = Object.keys(MARKET_VALUE.league).sort(
	(a, b) => leagueFactor(a) - leagueFactor(b),
);
const rankArb = fc.nat(LEAGUES.length - 1);

const inputArb: fc.Arbitrary<PlayerValueInput> = fc.record({
	id: fc.constantFrom("p1", "p2", "faker", "x"),
	role: fc.constantFrom<Role>(...ROLES),
	age: fc.integer({ min: 15, max: 40 }),
	attributes: attributesArb,
	remainders: remaindersArb,
	level: fc.integer({ min: 0, max: 100 }),
	league: fc.constantFrom(...LEAGUES),
	form: fc.option(
		fc.record({
			rating: fc.integer({ min: 0, max: 10_000 }),
			median: fc.integer({ min: 0, max: 10_000 }),
		}),
	),
	titles: fc.record({
		league: fc.integer({ min: 0, max: 4 }),
		international: fc.integer({ min: 0, max: 4 }),
	}),
	awards: fc.record({
		leagueMvp: fc.integer({ min: 0, max: 4 }),
		allPro1: fc.integer({ min: 0, max: 4 }),
	}),
});
const seedArb = fc.integer({ min: 0, max: 0xffff_ffff });

describe("V1: pure and deterministic, in whole dollars", () => {
	test("fixed cases give the same dollars on every platform", () => {
		expect(playerMarketValue(still(), 1).value).toBe(1_650_000);
		expect(playerMarketValue(still({ level: 72 }), 1).value).toBe(440_000);
		expect(
			playerMarketValue(
				still({
					league: "LCP",
					form: { rating: 6500, median: 6000 },
					titles: { league: 1, international: 0 },
				}),
				1,
			),
		).toEqual({
			value: 1_138_500,
			parts: {
				base: 1_650_000,
				age: 0,
				league: -660_000,
				role: 0,
				form: 49_500,
				titles: 99_000,
				awards: 0,
				limit: 0,
			},
		});
	});

	test("the same input and seed always give the same safe integer", async () => {
		await fc.assert(
			fc.property(inputArb, seedArb, (input, seed) => {
				const first = playerMarketValue(input, seed);
				expect(Number.isSafeInteger(first.value)).toBe(true);
				expect(playerMarketValue(structuredClone(input), seed)).toEqual(first);
			}),
		);
	});
});

describe("V2 and V3: monotone in level, league, form and titles", () => {
	test("V2: one more level point never lowers the value", async () => {
		await fc.assert(
			fc.property(inputArb, seedArb, (input, seed) => {
				const level = min(input.level, 99);
				const lower = playerMarketValue({ ...input, level }, seed);
				const higher = playerMarketValue({ ...input, level: level + 1 }, seed);
				expect(higher.value).toBeGreaterThanOrEqual(lower.value);
			}),
		);
	});

	test("V2: level 0 and 100 stay within the limits", () => {
		expect(playerMarketValue(still({ level: 0 }), 1).value).toBe(22_000);
		expect(playerMarketValue(still({ level: 100 }), 1).value).toBe(6_600_000);
	});

	test("V3: a league that pays more, better form or more titles never lower the value", async () => {
		await fc.assert(
			fc.property(
				inputArb,
				seedArb,
				rankArb,
				rankArb,
				fc.integer({ min: 0, max: 3000 }),
				(input, seed, one, other, step) => {
					const value = (changes: Partial<PlayerValueInput>) =>
						playerMarketValue({ ...input, ...changes }, seed).value;
					const now = value({});
					const inLeague = (rank: number) =>
						value({ league: LEAGUES[rank] ?? input.league });
					expect(inLeague(max(one, other))).toBeGreaterThanOrEqual(
						inLeague(min(one, other)),
					);
					if (input.form) {
						const rating = input.form.rating + step;
						expect(
							value({ form: { ...input.form, rating } }),
						).toBeGreaterThanOrEqual(now);
					}
					const { league: won, international } = input.titles;
					expect(
						value({ titles: { league: won + 1, international } }),
					).toBeGreaterThanOrEqual(now);
					expect(
						value({
							titles: { league: won, international: international + 1 },
						}),
					).toBeGreaterThanOrEqual(now);
					const { leagueMvp, allPro1 } = input.awards;
					expect(
						value({ awards: { leagueMvp: leagueMvp + 1, allPro1 } }),
					).toBeGreaterThanOrEqual(now);
					expect(
						value({ awards: { leagueMvp, allPro1: allPro1 + 1 } }),
					).toBeGreaterThanOrEqual(now);
				},
			),
		);
	});

	test("V3: the league that pays least and no series in the season", () => {
		const result = playerMarketValue(still({ league: "CD" }), 1);
		expect(result.value).toBe(247_500);
		expect(result.parts.form).toBe(0);
	});

	test("V3: form and titles stop at their caps", () => {
		const capped = playerMarketValue(
			still({
				form: { rating: 10_000, median: 0 },
				titles: { league: 9, international: 9 },
			}),
			1,
		);
		expect(capped.parts.form).toBe(247_500);
		expect(capped.parts.titles).toBe(412_500);
	});

	test("an MVP adds 10 % and a first all-pro team 5 % (#2020)", () => {
		const parts = (changes: Partial<PlayerValueInput>) =>
			playerMarketValue(still(changes), 1).parts;
		expect(parts({ awards: { leagueMvp: 1, allPro1: 0 } }).awards).toBe(
			165_000,
		);
		expect(parts({ awards: { leagueMvp: 0, allPro1: 1 } }).awards).toBe(82_500);
		// The titles come first; the awards add what the cap leaves.
		expect(
			parts({
				titles: { league: 2, international: 0 },
				awards: { leagueMvp: 1, allPro1: 1 },
			}),
		).toMatchObject({ titles: 330_000, awards: 82_500 });
	});

	test("titles and awards together never pass 25 % (#2020)", async () => {
		await fc.assert(
			fc.property(inputArb, seedArb, (input, seed) => {
				const { base, age, league, role, titles, awards } = playerMarketValue(
					input,
					seed,
				).parts;
				const before = base + age + league + role;
				expect(titles).toBeGreaterThanOrEqual(0);
				expect(awards).toBeGreaterThanOrEqual(0);
				// Each of the steps rounds to whole dollars.
				expect(titles + awards).toBeLessThanOrEqual(before / 4 + 1);
			}),
		);
	});
});

describe("V4 and V5: age against the curve and the hidden peak", () => {
	test("V4: a rising player is worth at least the level of today, a falling one at most", () => {
		const young = playerMarketValue(
			still({
				age: 17,
				attributes: { ...flat(60), workEthic: 100 },
				level: 80,
			}),
			1,
		);
		const old = playerMarketValue(
			still({ age: 32, attributes: { ...flat(60), workEthic: 0 }, level: 80 }),
			1,
		);
		expect(young.parts.age).toBeGreaterThan(0);
		expect(old.parts.age).toBeLessThan(0);
		expect(young.value).toBeGreaterThan(old.value);
	});

	test("V4: a year younger never lowers the value", async () => {
		await fc.assert(
			fc.property(inputArb, seedArb, (input, seed) => {
				const older = playerMarketValue({ ...input, age: input.age + 1 }, seed);
				expect(playerMarketValue(input, seed).value).toBeGreaterThanOrEqual(
					older.value,
				);
			}),
		);
	});

	test("V4: more work ethic never lowers the value", async () => {
		await fc.assert(
			fc.property(
				inputArb,
				seedArb,
				fc.integer({ min: 0, max: 99 }),
				(input, seed, ethic) => {
					const value = (workEthic: number) =>
						playerMarketValue(
							{ ...input, attributes: { ...input.attributes, workEthic } },
							seed,
						).value;
					expect(value(ethic + 1)).toBeGreaterThanOrEqual(value(ethic));
				},
			),
		);
	});

	test("V4: a point of work ethic that shows a rise a year earlier keeps the value", () => {
		// #1925: laning reaches 88 in the first year instead of 87 and 99
		// hundredths, and the brake near 100 must not jump with it.
		const value = (workEthic: number) =>
			playerMarketValue(
				{
					id: "p2",
					role: "support",
					age: 17,
					level: 78,
					league: "VCS",
					form: { rating: 8029, median: 9987 },
					titles: { league: 2, international: 3 },
					awards: { leagueMvp: 0, allPro1: 0 },
					remainders: {
						lanes: -6,
						farming: 6,
						waves: 69,
						lanePressure: 99,
						roaming: 69,
						vision: 4,
						anticipation: 59,
						objectiveControl: 95,
						teamfight: -25,
						mechanics: 71,
						positioning: -75,
						aggression: -65,
						skirmishing: -81,
						resilience: 38,
						experience: -75,
						consistency: -91,
						focus: 1,
						shotcalling: -45,
						communication: 17,
						versatility: -75,
						teamwork: -5,
					},
					attributes: {
						...{
							lanes: 87,
							farming: 79,
							waves: 45,
							lanePressure: 44,
							matchupKnowledge: 9,
							macro: 42,
							roaming: 20,
							vision: 34,
							anticipation: 96,
							objectiveControl: 13,
							teamfight: 37,
							mechanics: 35,
							positioning: 70,
							aggression: 56,
							skirmishing: 19,
							composure: 27,
							resilience: 99,
							experience: 42,
							consistency: 56,
							focus: 70,
							shotcalling: 66,
							communication: 78,
							versatility: 77,
							teamwork: 88,
						},
						workEthic,
					},
				},
				2643830170,
			).value;
		expect(value(97)).toBeGreaterThanOrEqual(value(96));
	});

	test("V5: two careers give the same value when the player's peak is the same", async () => {
		await fc.assert(
			fc.property(inputArb, seedArb, seedArb, (input, a, b) => {
				fc.pre(agePeak(a, input.id) === agePeak(b, input.id));
				expect(playerMarketValue(input, a)).toEqual(
					playerMarketValue(input, b),
				);
			}),
		);
	});

	test("V5: a late peak is worth more than an early one at the same level", () => {
		const seeds = Array.from({ length: 200 }, (_, seed) => seed);
		const early = seeds.find((seed) => agePeak(seed, "p1") === -2);
		const late = seeds.find((seed) => agePeak(seed, "p1") === 2);
		if (early === undefined || late === undefined) throw new Error("no peak");
		const player = still({ age: 26, attributes: flat(60), level: 80 });
		expect(playerMarketValue(player, late).value).toBeGreaterThan(
			playerMarketValue(player, early).value,
		);
	});
});

describe("V6 to V8: the breakdown, the limits and the role", () => {
	test("V6: the parts add up to the value", async () => {
		await fc.assert(
			fc.property(inputArb, seedArb, (input, seed) => {
				const { value, parts } = playerMarketValue(input, seed);
				expect(sum(parts)).toBe(value);
			}),
		);
	});

	test("V6: everything at the minimum", () => {
		expect(playerMarketValue(still({ level: 0, league: "CD" }), 1)).toEqual({
			value: 20_000,
			parts: {
				base: 22_000,
				age: 0,
				league: -18_700,
				role: 0,
				form: 0,
				titles: 0,
				awards: 0,
				limit: 16_700,
			},
		});
	});

	test("V7: always within the limits, in safe integers", async () => {
		await fc.assert(
			fc.property(inputArb, seedArb, (input, seed) => {
				const { value } = playerMarketValue(input, seed);
				expect(value).toBeGreaterThanOrEqual(MARKET_VALUE.limits.min);
				expect(value).toBeLessThanOrEqual(MARKET_VALUE.limits.max);
			}),
		);
		const top = playerMarketValue(
			still({
				level: 100,
				form: { rating: 10_000, median: 0 },
				titles: { league: 2, international: 2 },
			}),
			1,
		);
		expect(top.value).toBe(9_240_000);
	});

	test("V7: rejects a league without a factor, and titles or awards that are no count", () => {
		expect(() => playerMarketValue(still({ league: "LDL" }), 1)).toThrow(
			RangeError,
		);
		expect(() =>
			playerMarketValue(still({ titles: { league: -1, international: 0 } }), 1),
		).toThrow(RangeError);
		expect(() =>
			playerMarketValue(still({ awards: { leagueMvp: 0.5, allPro1: 0 } }), 1),
		).toThrow(RangeError);
	});

	test("V8: with the role factors all equal, the role adds nothing", async () => {
		expect(new Set(Object.values(MARKET_VALUE.role))).toEqual(
			new Set([10_000]),
		);
		await fc.assert(
			fc.property(inputArb, seedArb, (input, seed) => {
				expect(playerMarketValue(input, seed).parts.role).toBe(0);
			}),
		);
	});
});

test("the value at the player's own peak is the career's; a neutral one hides it", () => {
	const young = still({ age: 19, attributes: flat(70), level: 70 });
	const values = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => {
		const value = playerMarketValue(young, seed);
		expect(playerValueAtPeak(young, agePeak(seed, young.id))).toEqual(value);
		return value.value;
	});
	expect(new Set(values).size).toBeGreaterThan(1);
});
