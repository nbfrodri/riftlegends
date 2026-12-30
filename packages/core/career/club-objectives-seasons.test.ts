import { careerViews } from "@rift-legends/contracts";
import { beforeAll, describe, expect, it } from "vitest";
import { idiv } from "../math/int";
import { inTwoSplits, secondSeason } from "./ai-boards.fixtures";
import { type Fact, playToTheEnd } from "./career.fixtures";
import {
	adjusts,
	asks,
	budgetOf,
	budgetsOf,
	closedOne,
	decide,
	expectReopens,
	losing,
	money,
} from "./club-objectives.fixtures";
import { careerOf, change } from "./prestige.fixtures";

// Plan 55, B1 to B4 and K6 (#2086) over whole seasons: what a decision changed
// decides verdicts, trust, sackings and budgets, live and after reopening.

describe("the changed objectives of a club (plan 55, B1)", () => {
	describe("that an AI club meets", () => {
		let met: ReturnType<typeof closedOne>;
		beforeAll(() => {
			met = closedOne();
			const { game, facts } = met;
			decide(game, facts, ...asks(game, "forge", "top4"));
			expectReopens(game, facts);
			facts.push(...playToTheEnd(game, "shoal"));
		});

		it("give it the same verdict, trust and budget, closed at any point", () => {
			const { game, facts } = met;
			// Last of four: it missed the final its place asked for.
			expect(careerOf(game).career.aiBoards.get("forge")).toMatchObject({
				current: { season: 2027, objectives: [{ met: true }] },
				trust: 10_000,
				reason: null,
			});
			expectReopens(game, facts);
			facts.push(...game.send("career.nextSeason", {}));
			expect(budgetOf(facts, "forge").transferBudget.parts.objectives).toBe(0);
			expectReopens(game, facts);
		});
	});

	describe("missed by an AI manager", () => {
		let missed: ReturnType<typeof closedOne>;
		const miss = () => {
			const { game, facts } = missed;
			decide(game, facts, ...asks(game, "forge", "final"));
			facts.push(...playToTheEnd(game, "shoal"));
			expectReopens(game, facts);
		};
		const sacked = () =>
			missed.facts.filter(
				({ type, team }) => type === "career.managerLeft" && team === "forge",
			);
		beforeAll(() => {
			missed = closedOne();
			miss();
		});

		it("sack them after two seasons running, closed or not", () => {
			const { game, facts } = missed;
			expect(sacked()).toHaveLength(0);
			facts.push(...game.send("career.nextSeason", {}));
			expectReopens(game, facts);
			miss();
			expect(sacked()).toMatchObject([{ reason: "sacked" }]);
			facts.push(...game.send("career.nextSeason", {}));
			expectReopens(game, facts);
		});
	});

	it("are inherited by the manager who takes the club over mid-season", () => {
		const { game, facts, change: patch, send, play, club } = secondSeason(true);
		const own = facts as Fact[];
		const move = (team: string) => {
			const offerId = `offer-${team}`;
			patch({ offers: [{ team, offerId, kind: "preseason", expires: 20 }] });
			send("career.acceptOffer", { offerId });
		};
		move("forge");
		const { season } = careerOf(game);
		patch({ season: { ...club().season, season: inTwoSplits(season) } });
		// Last of four in both: a top 4 is met, the final its place asks is not.
		decide(game, own, ...asks(game, "forge", "top4"));
		play(true);
		move("breakwater");
		expect(careerOf(game).career.aiBoards.get("forge")).toMatchObject({
			current: { objectives: [{ id: "rift-league/spring", met: true }] },
			inherited: ["rift-league/spring"],
			trust: 10_000,
		});
		expectReopens(game, own);
	});

	it("never change once resolved", () => {
		const { game, facts, play } = secondSeason(true);
		const { career, season } = careerOf(game);
		change(game, {
			season: { ...career.season, season: inTwoSplits(season) },
		});
		const late = ["shoal", "forge"].map((team) => asks(game, team, "top4"));
		play(true);
		for (const [spring, summer] of late) {
			if (!spring || !summer) throw new Error("not two splits");
			const decided = () => decide(game, facts as Fact[], spring);
			expect(decided).toThrow(RangeError);
			decide(game, facts as Fact[], summer);
		}
		expect(careerOf(game).career.objectiveChanges).toHaveLength(2);
	});
});

describe("a raised objective that is missed (plan 55, B2)", () => {
	/** A season in which every AI club is asked for the final. */
	function raised(first: boolean) {
		const { game, facts } = first ? losing() : closedOne();
		const rivals = [...careerOf(game).season.graph.teams.keys()].filter(
			(team) => team !== "shoal",
		);
		decide(game, facts, ...rivals.flatMap((team) => asks(game, team, "final")));
		facts.push(...playToTheEnd(game, "shoal"));
		const { career } = careerOf(game);
		const missed = rivals.filter((team) =>
			career.aiBoards.get(team)?.current.objectives.some(({ met }) => !met),
		);
		// Forge would have missed it anyway: another one misses what was raised.
		expect(missed).toContain("forge");
		expect(missed.length).toBeGreaterThan(1);
		expectReopens(game, facts);
		const boards = missed.map((team) => career.aiBoards.get(team));
		facts.push(...game.send("career.nextSeason", {}));
		return { game, facts, missed, boards };
	}

	let years: Record<"later" | "first", ReturnType<typeof raised>>;
	beforeAll(() => {
		years = { later: raised(false), first: raised(true) };
	});

	it("costs trust as any other, and alone it never sacks", () => {
		const { facts, missed, boards } = years.later;
		// Forge, the last, missed by far; the third of four, by one place, which
		// counts half (#2236).
		for (const [n, team] of missed.entries())
			expect(boards[n]).toMatchObject({
				trust: team === "forge" ? 1000 : 9667,
				reason: null,
			});
		expect(facts.some(({ type }) => type === "career.managerLeft")).toBe(false);
	});

	it.each([
		["", "later"],
		[", all it takes in the first year", "first"],
	] as const)("cuts the budget as any other%s", (_, year) => {
		const { game, facts, missed } = years[year];
		for (const team of missed) {
			const { base, objectives } = budgetOf(facts, team).transferBudget.parts;
			expect(-objectives).toBe(idiv(base, 2));
		}
		// Its first year is forgiven: the next season starts from full trust.
		if (year === "first")
			for (const team of missed)
				expect(careerOf(game).career.aiBoards.get(team)).toMatchObject({
					trust: 10_000,
					reason: null,
				});
		expectReopens(game, facts);
	});

	it("warns the user before the next one can sack them (B3)", () => {
		const { game, facts } = closedOne();
		const { career } = careerOf(game);
		const [closed] = career.history;
		if (!closed) throw new Error("no closed season");
		change(game, {
			history: [
				closed,
				{ season: 2026, objectives: [{ id: "x", met: false }] },
			],
		});
		decide(game, facts, ...asks(game, "shoal", "final"));
		expect(game.query("career.overview", {}).board).toMatchObject({
			nextMissSacks: true,
		});
	});
});

describe("the money a club owes (plan 55, B4 and K6)", () => {
	it("is owed by the club: whoever takes it sees it before and pays it once", () => {
		const { game, facts } = losing();
		decide(game, facts, adjusts("forge", 2027, -5000));
		const owed = {
			season: 2027,
			kind: "transfers",
			amount: -5000,
			dilemma: "dilemma-1",
		};
		change(game, {
			offers: ["forge", "breakwater"].map((team) => ({
				offerId: `offer-${team}`,
				team,
				kind: "preseason" as const,
				expires: 9,
			})),
		});
		const [forge, breakwater] = careerViews.offers.parse(
			game.query("career.offers", {}),
		);
		expect(forge?.owed).toEqual([owed]);
		expect(breakwater).not.toHaveProperty("owed");
		facts.push(...game.send("career.acceptOffer", { offerId: "offer-forge" }));
		expect(money(game).adjusted).toEqual([owed]);
		expectReopens(game, facts);
		facts.push(...playToTheEnd(game, "forge"));
		facts.push(...game.send("career.nextSeason", {}));
		expectReopens(game, facts);
		const { adjusted } = budgetsOf(facts);
		expect(adjusted).toMatchObject([{ team: "forge", amount: -5000 }]);
		const now = money(game);
		expect(now.adjusted).toEqual([owed]);
		const { value } = budgetOf(facts, "forge").transferBudget;
		expect(now.transferBudget.value).toBe(value - 5000);
		facts.push(...playToTheEnd(game, "forge"));
		facts.push(...game.send("career.nextSeason", {}));
		expect(budgetsOf(facts)).not.toHaveProperty("adjusted");
		expect(money(game)).not.toHaveProperty("adjusted");
		expectReopens(game, facts);
	});
});
