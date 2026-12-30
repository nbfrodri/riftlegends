import {
	MARKET_VALUE,
	STAFF_ATTRIBUTES,
	STAFF_ROLES,
	type StaffAttribute,
	type StaffRole,
	staffContract,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { max, min } from "../math/int";
import { positionLevel } from "../staff/level";
import { leagueFactor } from "./factors";
import { type StaffValueInput, staffMarketValue } from "./staff-value";
import { transferTerms, withSigningBuyout } from "./transfer";

const flat = (value: number) =>
	Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, value])) as Record<
		StaffAttribute,
		number
	>;

function coach(overrides: Partial<StaffValueInput> = {}): StaffValueInput {
	return {
		member: { attributes: flat(90), knownRole: { role: "headCoach" } },
		position: "headCoach",
		league: "LCK",
		titles: { league: 0, international: 0 },
		...overrides,
	};
}

test("P10: staff have only the buyout fixed at signing", () => {
	const contract = staffContract(2027).parse({
		staff: "coach",
		salary: 100_000,
		untilSeason: 2028,
		estimated: [],
	});
	const signed = withSigningBuyout(
		contract,
		2027,
		staffMarketValue(coach()).value,
	);
	expect(signed).toEqual({ ...contract, buyout: 2_062_500 });
	const today = staffMarketValue(coach({ position: "analyst" }));
	expect(transferTerms(signed, 2028, today.value)).toEqual({
		price: null,
		buyout: 2_062_500,
	});
	expect(transferTerms(signed, 2029, today.value)).toEqual({
		price: null,
		buyout: null,
	});
});

const attributesArb = fc.record(
	Object.fromEntries(
		STAFF_ATTRIBUTES.map((key) => [key, fc.integer({ min: 0, max: 100 })]),
	) as Record<StaffAttribute, fc.Arbitrary<number>>,
);
/** Every league with a factor, from the one that pays least. */
const LEAGUES = Object.keys(MARKET_VALUE.league).sort(
	(a, b) => leagueFactor(a) - leagueFactor(b),
);
const rankArb = fc.nat(LEAGUES.length - 1);

const positionArb = fc.constantFrom<StaffRole>(...STAFF_ROLES);
const inputArb: fc.Arbitrary<StaffValueInput> = fc.record({
	member: fc.record({
		attributes: attributesArb,
		knownRole: fc.constant({ role: "analyst" as const }),
	}),
	position: fc.option(positionArb),
	league: fc.constantFrom(...LEAGUES),
	titles: fc.record({
		league: fc.integer({ min: 0, max: 4 }),
		international: fc.integer({ min: 0, max: 4 }),
	}),
});

describe("T6: the staff value", () => {
	test("a director is worth 40% of the base", () => {
		const director = coach({ position: "sportingDirector" });
		expect(staffMarketValue(director).value).toBe(1_100_000);
	});

	test("a head coach of level 90 in the best league", () => {
		expect(staffMarketValue(coach())).toEqual({
			value: 1_375_000,
			parts: {
				base: 2_750_000,
				position: -1_375_000,
				league: 0,
				titles: 0,
				limit: 0,
			},
		});
	});

	test("league and titles scale it like a player's", () => {
		const result = staffMarketValue(
			coach({ league: "LCP", titles: { league: 1, international: 1 } }),
		);
		expect(result.value).toBe(1_031_250);
	});

	test("the level is that of the position held, not of the known role", async () => {
		await fc.assert(
			fc.property(attributesArb, positionArb, (attributes, position) => {
				const held = staffMarketValue({
					...coach({ position }),
					member: { attributes, knownRole: { role: "headCoach" } },
				});
				const level = positionLevel(attributes, position);
				const sameLevel = staffMarketValue({
					...coach({ position }),
					member: { attributes: flat(level), knownRole: { role: "analyst" } },
				});
				expect(held).toEqual(sameLevel);
			}),
		);
	});

	test("a person without a position is valued by the known role", () => {
		const member = {
			attributes: flat(80),
			knownRole: { role: "positionalCoach", position: "mid" },
		} as const;
		expect(staffMarketValue(coach({ member, position: null }))).toEqual(
			staffMarketValue(coach({ member, position: "positionalCoach" })),
		);
	});

	test("no age projection: only the level, position, league and titles count", async () => {
		await fc.assert(
			fc.property(inputArb, (input) => {
				const { value, parts } = staffMarketValue(input);
				expect(Object.keys(parts)).toEqual([
					"base",
					"position",
					"league",
					"titles",
					"limit",
				]);
				expect(Object.values(parts).reduce((a, b) => a + b, 0)).toBe(value);
				expect(value).toBeGreaterThanOrEqual(MARKET_VALUE.limits.min);
				expect(value).toBeLessThanOrEqual(MARKET_VALUE.limits.max);
			}),
		);
	});

	test("a league that pays more or more titles never lower it", async () => {
		await fc.assert(
			fc.property(inputArb, rankArb, rankArb, (input, one, other) => {
				const now = staffMarketValue(input).value;
				const inLeague = (rank: number) =>
					staffMarketValue({
						...input,
						league: LEAGUES[rank] ?? input.league,
					}).value;
				expect(inLeague(max(one, other))).toBeGreaterThanOrEqual(
					inLeague(min(one, other)),
				);
				expect(
					staffMarketValue({
						...input,
						titles: { ...input.titles, league: input.titles.league + 1 },
					}).value,
				).toBeGreaterThanOrEqual(now);
			}),
		);
	});
});
