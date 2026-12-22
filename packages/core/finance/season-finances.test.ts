import {
	type ClubBudget,
	type FinanceFact,
	financeFacts,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import {
	boardLimits,
	foldFinances,
	type SeasonFinances,
	unspentOf,
} from "./season-finances";

const budget = (transfers: number): ClubBudget => ({
	income: {
		value: 5 * transfers,
		parts: {
			distribution: 5 * transfers,
			sponsorship: 0,
			prizes: 0,
			fans: 0,
		},
	},
	transferBudget: {
		value: transfers,
		parts: { base: transfers, objectives: 0, carryover: 0 },
	},
	wageCap: {
		value: 3 * transfers,
		parts: { base: 3 * transfers, leagueMinimum: 0 },
	},
});

const opened = (season = 2026): FinanceFact => ({
	type: "finance.budgetSet",
	position: 0,
	season,
	clubs: [
		{ team: "forge", ...budget(1000) },
		{ team: "shoal", ...budget(800) },
	],
});
const moved = (
	team: string,
	kind: "transfer" | "buyout" | "sale" | "release",
	amount: number,
): FinanceFact =>
	financeFacts.schema.parse({
		type: "finance.moved",
		position: 1,
		team,
		kind,
		amount,
		player: "someone",
		...(kind !== "release" && { counterpart: "other" }),
	});
const granted: FinanceFact = {
	type: "finance.requestResolved",
	position: 2,
	team: "forge",
	asked: 250,
	granted: 125,
	reason: "reputation",
	reputation: 4000,
	trust: 10_000,
};
const fold = (...facts: FinanceFact[]) => {
	const finances = foldFinances(null, facts);
	if (!finances) throw new Error("no budget");
	return finances;
};
const left = (finances: SeasonFinances, team = "forge") =>
	unspentOf(finances, team);

describe("the season's money is the fold of its facts (plan 30, H1)", () => {
	it("starts from what the board of each club set", () => {
		const finances = fold(opened());
		expect(boardLimits(finances, "shoal")).toEqual({
			transferBudget: 800,
			wageCap: 2400,
			moves: [],
		});
		expect(boardLimits(finances, "nobody")).toBeNull();
	});

	it("spends from the club that moves the money, twice on the same day too", () => {
		const finances = fold(
			opened(),
			moved("forge", "transfer", 300),
			moved("forge", "transfer", 300),
			moved("forge", "buyout", 100),
			moved("forge", "release", 50),
			moved("forge", "sale", 20),
		);
		expect(left(finances)).toBe(270);
		expect(left(finances, "shoal")).toBe(800);
	});

	it("adds what the board granted to the transfers of the club that asked, not to its wages", () => {
		const finances = fold(opened(), granted);
		expect(boardLimits(finances, "forge")).toMatchObject({
			transferBudget: 1125,
			wageCap: 3000,
		});
		expect(left(finances)).toBe(1125);
		expect(left(finances, "shoal")).toBe(800);
	});

	it("opens each season with nothing of the last one but its new budget", () => {
		const facts = [opened(), moved("forge", "transfer", 300), granted];
		expect(fold(...facts, opened(2027))).toEqual(fold(opened(2027)));
	});

	it("gives the same whether the facts come at once or in blocks", () => {
		const facts = [opened(), moved("forge", "sale", 300), granted];
		const blocks = facts.reduce<SeasonFinances | null>(
			(finances, fact) => foldFinances(finances, [fact]),
			null,
		);
		expect(blocks).toEqual(fold(...facts));
	});
});
