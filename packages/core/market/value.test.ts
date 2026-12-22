import {
	MARKET_VALUE,
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
	playerContract,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { max, min } from "../math/int";
import { agePeak } from "../players/age";
import { transferTerms, withSigningBuyout } from "./transfer";
import { type PlayerValueInput, playerMarketValue } from "./value";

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
		leagueLevel: 10_000,
		form: null,
		titles: { league: 0, international: 0 },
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
	expect(reopened).toEqual({ ...terms, buyout: 2_250_000 });
	const today = playerMarketValue(
		still({ level: 95, titles: { league: 0, international: 1 } }),
		1,
	);
	expect(transferTerms(reopened, 2028, today.value)).toEqual({
		price: 2_250_000,
		buyout: 2_250_000,
	});
	const renewal = withSigningBuyout(
		{ ...reopened, untilSeason: 2030 },
		2028,
		today.value,
	);
	expect(renewal.buyout).toBe(8_050_000);
	expect(reopened.buyout).toBe(2_250_000);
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
const inputArb: fc.Arbitrary<PlayerValueInput> = fc.record({
	id: fc.constantFrom("p1", "p2", "faker", "x"),
	role: fc.constantFrom<Role>(...ROLES),
	age: fc.integer({ min: 15, max: 40 }),
	attributes: attributesArb,
	remainders: remaindersArb,
	level: fc.integer({ min: 0, max: 100 }),
	leagueLevel: fc.integer({ min: 0, max: 10_000 }),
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
});
const seedArb = fc.integer({ min: 0, max: 0xffff_ffff });

describe("V1: pure and deterministic, in whole dollars", () => {
	test("fixed cases give the same dollars on every platform", () => {
		expect(playerMarketValue(still(), 1).value).toBe(1_500_000);
		expect(playerMarketValue(still({ level: 72 }), 1).value).toBe(400_000);
		expect(
			playerMarketValue(
				still({
					leagueLevel: 5000,
					form: { rating: 6500, median: 6000 },
					titles: { league: 1, international: 0 },
				}),
				1,
			),
		).toEqual({
			value: 1_121_250,
			parts: {
				base: 1_500_000,
				age: 0,
				league: -525_000,
				role: 0,
				form: 48_750,
				titles: 97_500,
				limit: 0,
			},
		});
	});

	test("the same input and seed always give the same safe integer", () => {
		fc.assert(
			fc.property(inputArb, seedArb, (input, seed) => {
				const first = playerMarketValue(input, seed);
				expect(Number.isSafeInteger(first.value)).toBe(true);
				expect(playerMarketValue(structuredClone(input), seed)).toEqual(first);
			}),
		);
	});
});

describe("V2 and V3: monotone in level, league, form and titles", () => {
	test("V2: one more level point never lowers the value", () => {
		fc.assert(
			fc.property(inputArb, seedArb, (input, seed) => {
				const level = min(input.level, 99);
				const lower = playerMarketValue({ ...input, level }, seed);
				const higher = playerMarketValue({ ...input, level: level + 1 }, seed);
				expect(higher.value).toBeGreaterThanOrEqual(lower.value);
			}),
		);
	});

	test("V2: level 0 and 100 stay within the limits", () => {
		expect(playerMarketValue(still({ level: 0 }), 1).value).toBe(
			MARKET_VALUE.limits.min,
		);
		expect(playerMarketValue(still({ level: 100 }), 1).value).toBe(6_000_000);
	});

	test("V3: a better league, form or more titles never lower the value", () => {
		fc.assert(
			fc.property(
				inputArb,
				seedArb,
				fc.integer({ min: 0, max: 10_000 }),
				fc.integer({ min: 0, max: 3000 }),
				(input, seed, league, step) => {
					const value = (changes: Partial<PlayerValueInput>) =>
						playerMarketValue({ ...input, ...changes }, seed).value;
					const now = value({});
					expect(
						value({ leagueLevel: max(input.leagueLevel, league) }),
					).toBeGreaterThanOrEqual(now);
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
				},
			),
		);
	});

	test("V3: league level 0 and no series in the season", () => {
		const result = playerMarketValue(still({ leagueLevel: 0 }), 1);
		expect(result.value).toBe(450_000);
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
		expect(capped.parts.form).toBe(225_000);
		expect(capped.parts.titles).toBe(375_000);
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

	test("V4: a year younger never lowers the value", () => {
		fc.assert(
			fc.property(inputArb, seedArb, (input, seed) => {
				const older = playerMarketValue({ ...input, age: input.age + 1 }, seed);
				expect(playerMarketValue(input, seed).value).toBeGreaterThanOrEqual(
					older.value,
				);
			}),
		);
	});

	test("V4: more work ethic never lowers the value", () => {
		fc.assert(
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

	test("V5: two careers give the same value when the player's peak is the same", () => {
		fc.assert(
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
	test("V6: the parts add up to the value", () => {
		fc.assert(
			fc.property(inputArb, seedArb, (input, seed) => {
				const { value, parts } = playerMarketValue(input, seed);
				expect(sum(parts)).toBe(value);
			}),
		);
	});

	test("V6: everything at the minimum", () => {
		expect(playerMarketValue(still({ level: 0, leagueLevel: 0 }), 1)).toEqual({
			value: 20_000,
			parts: {
				base: 20_000,
				age: 0,
				league: -14_000,
				role: 0,
				form: 0,
				titles: 0,
				limit: 14_000,
			},
		});
	});

	test("V7: always within the limits, in safe integers", () => {
		fc.assert(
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
		expect(top.value).toBe(8_400_000);
	});

	test("V7: rejects a league level out of 0..10,000 and negative titles", () => {
		expect(() => playerMarketValue(still({ leagueLevel: 10_001 }), 1)).toThrow(
			RangeError,
		);
		expect(() =>
			playerMarketValue(still({ titles: { league: -1, international: 0 } }), 1),
		).toThrow(RangeError);
	});

	test("V8: with the role factors all equal, the role adds nothing", () => {
		expect(new Set(Object.values(MARKET_VALUE.role))).toEqual(
			new Set([10_000]),
		);
		fc.assert(
			fc.property(inputArb, seedArb, (input, seed) => {
				expect(playerMarketValue(input, seed).parts.role).toBe(0);
			}),
		);
	});
});
