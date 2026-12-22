import { describe, expect, expectTypeOf, it } from "vitest";
import type { CompetitionId, PlayerId, StaffId } from "../ids";
import {
	decodeFact,
	encodeFact,
	leagueFinances,
	leagueRules,
	marketFacts,
	playerContract,
	staffContract,
} from "../index";

const terms = { salary: 0, untilSeason: 2027, estimated: ["salary"] };
const player = { player: "rookie", ...terms };

describe("C1: annual contracts in whole dollars", () => {
	it("accepts the current season, optional buyouts and separate holders", () => {
		const signed = playerContract(2027).parse(player);
		expect(signed).toEqual(player);
		expectTypeOf(signed.player).toEqualTypeOf<PlayerId>();
		const staff = { staff: "coach", ...terms, untilSeason: 2028, buyout: 0 };
		const hired = staffContract(2027).parse(staff);
		expect(hired).toEqual(staff);
		expectTypeOf(hired.staff).toEqualTypeOf<StaffId>();
		expect(staffContract(2027).safeParse(player).success).toBe(false);
	});

	it.each([-1, 0.5, Number.MAX_SAFE_INTEGER + 1])(
		"rejects %s dollars",
		(amount) => {
			for (const field of ["salary", "buyout"]) {
				expect(
					playerContract(2027).safeParse({ ...player, [field]: amount })
						.success,
				).toBe(false);
			}
		},
	);

	it("rejects expired, incomplete and ambiguous contracts", () => {
		for (const change of [
			{ untilSeason: 2026 },
			{ untilSeason: 2027.5 },
			{ untilSeason: undefined },
			{ salary: undefined },
			{ estimated: undefined },
			{ estimated: ["player"] },
			{ player: "" },
			{ staff: "coach" },
		]) {
			expect(
				playerContract(2027).safeParse({ ...player, ...change }).success,
			).toBe(false);
		}
	});
});

describe("H5: market.transferred records only the agreed fee", () => {
	const transfer = {
		type: "market.transferred",
		position: 3,
		player: "rookie",
		from: "a",
		to: "b",
		fee: 125_000,
	};

	it.each([0, transfer.fee])("round-trips a fee of %i", (fee) => {
		const fact = { ...transfer, fee };
		expect(decodeFact(marketFacts, encodeFact(fact))).toEqual(fact);
	});

	it("requires whole dollars and rejects a cached value or buyout", () => {
		for (const change of [
			{ fee: undefined },
			{ fee: -1 },
			{ fee: 0.5 },
			{ fee: Number.MAX_SAFE_INTEGER + 1 },
			{ value: 100_000 },
			{ buyout: 150_000 },
		]) {
			expect(
				marketFacts.schema.safeParse({ ...transfer, ...change }).success,
			).toBe(false);
		}
	});
});

const rules = {
	league: "custom",
	minimumSalary: 10,
	minRosterSize: 5,
	maxRosterSize: 8,
	importSlots: 2,
	residentFrom: ["custom"],
	estimated: [],
};

describe("C2: league rules", () => {
	it("defaults to three lock days and allows a league without a cap", () => {
		const parsed = leagueRules.parse(rules);
		expectTypeOf(parsed.league).toEqualTypeOf<CompetitionId>();
		expect(parsed).toEqual({ ...rules, rosterLockDays: 3 });
		const capped = { ...rules, salaryCap: 100, rosterLockDays: 0 };
		expect(leagueRules.parse(capped)).toEqual(capped);
	});

	it("rejects invalid limits and unknown fields", () => {
		for (const change of [
			{ minimumSalary: -1 },
			{ salaryCap: 1.5 },
			// Below the minimum salary of the smallest roster.
			{ salaryCap: 49 },
			{ minRosterSize: 4 },
			{ maxRosterSize: 4 },
			{ importSlots: 9 },
			{ importSlots: -1 },
			// The players of a league are always its residents.
			{ residentFrom: ["other"] },
			{ residentFrom: undefined },
			{ rosterLockDays: -1 },
			{ rosterLockDays: 1.5 },
			{ currency: "USD" },
		]) {
			expect(leagueRules.safeParse({ ...rules, ...change }).success).toBe(
				false,
			);
		}
	});
});

describe("the finances of a league", () => {
	const finances = {
		league: "custom",
		distribution: 100,
		prizePerWin: 0,
		bySeed: [{ sponsorship: 50, fans: 10 }],
		salaryShare: 3500,
		transferShare: 2000,
		wageShare: 6000,
		estimated: ["distribution"],
	};

	it("accepts whole dollars and shares of 1/10,000", () => {
		expect(leagueFinances.parse(finances)).toEqual(finances);
	});

	it("rejects fractions, missing seeds and shares over the income", () => {
		for (const change of [
			{ distribution: 0.5 },
			{ prizePerWin: -1 },
			{ bySeed: [] },
			{ bySeed: [{ sponsorship: 50 }] },
			{ salaryShare: 10_001 },
			{ wageShare: 0.6 },
			{ transferShare: 5000 },
			{ estimated: ["league"] },
			{ currency: "USD" },
		]) {
			expect(leagueFinances.safeParse({ ...finances, ...change }).success).toBe(
				false,
			);
		}
	});
});
