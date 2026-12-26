import { describe, expect, it } from "vitest";
import { decodeFact, encodeFact, financeFacts } from "../index";

const accepts = (fact: object) =>
	financeFacts.schema.safeParse({ position: 3, ...fact }).success;

const club = {
	team: "forge",
	income: {
		value: 100,
		parts: { distribution: 40, sponsorship: 30, prizes: 20, fans: 10 },
	},
	transferBudget: {
		value: 25,
		parts: { base: 20, objectives: -5, carryover: 10 },
	},
	wageCap: { value: 60, parts: { base: 60, leagueMinimum: 0 } },
};
const request = {
	type: "finance.requestResolved",
	team: "forge",
	asked: 5,
	granted: 2,
	reason: "reputation",
	reputation: 4000,
	trust: 10_000,
};
const sale = {
	type: "finance.moved",
	team: "forge",
	kind: "sale",
	amount: 500,
	player: "forge-top",
	counterpart: "shoal",
};

const decided = {
	team: "forge",
	kind: "transfers",
	amount: -120,
	dilemma: "dilemma-1",
};

describe("the finance facts (plan 30, H1)", () => {
	it.each([
		{ type: "finance.budgetSet", season: 2026, clubs: [club] },
		{
			type: "finance.budgetSet",
			season: 2027,
			clubs: [club],
			adjusted: [decided],
		},
		{ type: "finance.adjusted", season: 2027, ...decided },
		request,
		sale,
	])("round-trips $type", (fact) => {
		const placed = { position: 3, ...fact };
		expect(decodeFact(financeFacts, encodeFact(placed))).toEqual(placed);
	});

	it("tells how the fans of a club moved, once they do (#2014)", () => {
		const parts = { result: -5, titles: 3, rivals: -2, squad: 0, balance: 1 };
		const fans = { place: 2, previousPlace: 1, parts };
		const told = (moved: object) => ({
			type: "finance.budgetSet",
			season: 2027,
			clubs: [{ ...club, fans: moved }],
		});
		const placed = { position: 3, ...told(fans) };
		expect(decodeFact(financeFacts, encodeFact(placed))).toEqual(placed);
		expect(accepts(told({ ...fans, place: 0 }))).toBe(false);
		expect(accepts(told({ ...fans, parts: { ...parts, rivals: 1 } }))).toBe(
			false,
		);
	});

	it("holds whole dollars only", () => {
		expect(accepts({ ...sale, amount: 0.5 })).toBe(false);
		expect(accepts({ ...sale, amount: -1 })).toBe(false);
		expect(accepts({ ...request, granted: 1.5 })).toBe(false);
		const adjusted = { type: "finance.adjusted", season: 2027, ...decided };
		expect(accepts({ ...adjusted, amount: 0.5 })).toBe(false);
	});

	it("adjusts one of the two limits, and tells the decision behind it", () => {
		const adjusted = { type: "finance.adjusted", season: 2027, ...decided };
		expect(accepts({ ...adjusted, kind: "wageCap" })).toBe(true);
		expect(accepts({ ...adjusted, kind: "sale" })).toBe(false);
		expect(accepts({ ...adjusted, dilemma: "" })).toBe(false);
	});

	it("never grants more than what was asked", () => {
		expect(accepts({ ...request, granted: 5 })).toBe(true);
		expect(accepts({ ...request, granted: 6 })).toBe(false);
	});

	it("moves money for one person, a player or staff", () => {
		const { player: _, ...nobody } = sale;
		expect(accepts(nobody)).toBe(false);
		expect(accepts({ ...nobody, staff: "coach" })).toBe(true);
		expect(accepts({ ...sale, staff: "coach" })).toBe(false);
	});

	it("names the other club in everything but a release", () => {
		const { counterpart: _, ...alone } = sale;
		expect(accepts(alone)).toBe(false);
		expect(accepts({ ...alone, kind: "release" })).toBe(true);
		expect(accepts({ ...sale, kind: "release" })).toBe(false);
	});
});
