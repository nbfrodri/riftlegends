import { MARKET_VALUE, playerContract } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { min } from "../math/int";
import { transferTerms, withSigningBuyout } from "./transfer";

const season = 2027;
const player = playerContract(season).parse({
	player: "rookie",
	salary: 50_000,
	untilSeason: season,
	estimated: ["salary"],
});
const valueArb = fc.integer(MARKET_VALUE.limits);
const yearsArb = fc.integer({ min: 1, max: 10 });

describe("T1–T3: transfer terms today", () => {
	test("a season that is not a whole year is rejected, never priced", () => {
		const contract = { ...player, untilSeason: 2028 };
		expect(() => transferTerms(contract, 2027.5, 100_000)).toThrow(RangeError);
		expect(() => withSigningBuyout(contract, 2027.5, 100_000)).toThrow(
			RangeError,
		);
	});

	test.each([
		[1, 60_000],
		[2, 100_000],
		[3, 115_000],
		[4, 125_000],
		[5, 125_000],
	])("%i seasons left including this one, no clause", (years, price) => {
		const contract = { ...player, untilSeason: season + years - 1 };
		expect(transferTerms(contract, season, 100_000)).toEqual({
			price,
			buyout: null,
		});
	});

	test("a longer term never lowers the price and the clause caps it", async () => {
		await fc.assert(
			fc.property(
				valueArb,
				yearsArb,
				fc.nat(15_000_000),
				(value, years, buyout) => {
					const untilSeason = season + years - 1;
					const contract = { ...player, untilSeason };
					const { price } = transferTerms(contract, season, value);
					const longer = transferTerms(
						{ ...contract, untilSeason: untilSeason + 1 },
						season,
						value,
					);
					const capped = transferTerms({ ...contract, buyout }, season, value);
					return (
						price !== null &&
						longer.price !== null &&
						longer.price >= price &&
						capped.price === min(price, buyout) &&
						capped.buyout === buyout
					);
				},
			),
		);
	});

	test("the same contract is repriced from today's value and remaining years", () => {
		const contract = { ...player, untilSeason: season + 1, buyout: 150_000 };
		expect(transferTerms(contract, season, 100_000).price).toBe(100_000);
		expect(transferTerms(contract, season + 1, 120_000)).toEqual({
			price: 72_000,
			buyout: 150_000,
		});
	});

	test("zero is a binding clause", () => {
		expect(transferTerms({ ...player, buyout: 0 }, season, 100_000)).toEqual({
			price: 0,
			buyout: 0,
		});
	});

	test("no club terms without a contract or after its last season", () => {
		const free = { price: null, buyout: null };
		expect(transferTerms(null, season, 100_000)).toEqual(free);
		const expired = { ...player, buyout: 120_000 };
		expect(transferTerms(expired, season + 1, 100_000)).toEqual(free);
	});
});

test.each([-1, 0.5])("rejects a market value of %s dollars", (value) => {
	expect(() => withSigningBuyout(player, season, value)).toThrow();
	expect(() => transferTerms(player, season, value)).toThrow();
});

describe("T4: buyout at signing", () => {
	test.each([
		[1, 125_000],
		[2, 150_000],
		[3, 175_000],
		[5, 225_000],
	])("%i seasons signed", (years, buyout) => {
		const contract = { ...player, untilSeason: season + years - 1 };
		const signed = withSigningBuyout(contract, season, 100_000);
		expect(contract).not.toHaveProperty("buyout");
		expect(signed).toEqual({ ...contract, buyout });
	});

	test("both amounts round half dollars to even", () => {
		const long = { ...player, untilSeason: season + 3 };
		for (const [value, expected] of [
			[20_002, 25_002],
			[20_006, 25_008],
		] as const) {
			expect(withSigningBuyout(player, season, value).buyout).toBe(expected);
			expect(transferTerms(long, season, value).price).toBe(expected);
		}
	});

	test("cannot sign an expired term", () => {
		expect(() => withSigningBuyout(player, season + 1, 100_000)).toThrow(
			RangeError,
		);
	});
});
