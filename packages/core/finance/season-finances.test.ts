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
const adjusted = (
	amount: number,
	over: Partial<Extract<FinanceFact, { type: "finance.adjusted" }>> = {},
): FinanceFact => ({
	type: "finance.adjusted",
	position: 3,
	team: "forge",
	season: 2026,
	kind: "transfers",
	amount,
	dilemma: "dilemma-1",
	...over,
});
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

	it("moves the limit a decision names, of its club alone (plan 55, B4)", () => {
		const finances = fold(
			opened(),
			granted,
			adjusted(100),
			adjusted(-30),
			adjusted(-90, { kind: "wageCap" }),
		);
		expect(boardLimits(finances, "forge")).toMatchObject({
			transferBudget: 1195,
			wageCap: 2910,
		});
		expect(boardLimits(finances, "shoal")).toMatchObject({
			transferBudget: 800,
			wageCap: 2400,
		});
		expect(finances.request).toMatchObject({ team: "forge", granted: 125 });
	});

	it("keeps what is due next season out of this one's limits", () => {
		const finances = fold(opened(), adjusted(-120, { season: 2027 }));
		expect(boardLimits(finances, "forge")).toEqual(
			boardLimits(fold(opened()), "forge"),
		);
		expect(finances.adjustments).toHaveLength(1);
	});

	it("opens a season with what was due in it, told by its budgets", () => {
		const owed = {
			team: "forge",
			kind: "transfers",
			amount: -120,
			dilemma: "dilemma-1",
		} as const;
		const next = { ...opened(2027), adjusted: [owed] } as FinanceFact;
		const finances = fold(opened(), adjusted(-120, { season: 2027 }), next);
		expect(finances.adjustments).toEqual([{ ...owed, season: 2027 }]);
		expect(boardLimits(finances, "forge")?.transferBudget).toBe(880);
	});

	it("leaves nothing to carry over in a club that spent what it then lost", () => {
		const finances = fold(
			opened(),
			moved("forge", "transfer", 950),
			adjusted(-100),
		);
		expect(boardLimits(finances, "forge")?.transferBudget).toBe(900);
		expect(left(finances)).toBe(0);
	});

	it.each([
		["a club without a budget", { team: "nobody" }],
		["a season gone by", { season: 2025 }],
		["a season after the next", { season: 2028 }],
	])("refuses to adjust %s", (_, over) => {
		expect(() => fold(opened(), adjusted(10, over))).toThrow(RangeError);
	});
});
