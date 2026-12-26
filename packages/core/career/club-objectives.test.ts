import {
	careerFinances,
	careerViews,
	type FinanceFact,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { idiv } from "../math/int";
import { secondSeason } from "./ai-boards.fixtures";
import {
	careerCore,
	type Fact,
	forgeAt,
	playToTheEnd,
	reread,
} from "./career.fixtures";
import { clubObjectives, withObjectiveChanges } from "./club-objectives";
import { prospects } from "./market-people";
import { boardObjectives } from "./objectives";
import { careerOf, change, type Game } from "./prestige.fixtures";

// Plan 55, B1 to B4 and K6 (#2086): the objectives of a club are those of its
// place plus what its decisions changed, and everyone reads them from one
// function; the money of a decision counts in its season or the next one.
// Nothing emits these facts yet (#2087), so they are built here.

type Target = "final" | "top4" | "playoffs" | "notLast";

/** Gives the career the facts of a decision, as its command will. */
function decide(game: Game, facts: Fact[], ...decided: Fact[]) {
	const money = decided.filter(({ type }) => type.startsWith("finance."));
	game.move(...money);
	const { career } = careerOf(game);
	change(game, withObjectiveChanges(career, decided));
	for (const fact of decided) facts.push({ ...fact, position: facts.length });
}

/** The board of `team` asks for `target` in every split of the season. */
function asks(game: Game, team: string, target: Target): Fact[] {
	const { career, season } = careerOf(game);
	return clubObjectives(
		season,
		career,
	)(team).objectives.flatMap(({ id, kind }) =>
		kind === "placement"
			? [
					{
						type: "career.objectiveChanged",
						team,
						season: season.year,
						objective: id,
						target,
						dilemma: "dilemma-1",
					},
				]
			: [],
	);
}

const adjusts = (
	team: string,
	season: number,
	amount: number,
	kind = "transfers",
): Fact => ({
	type: "finance.adjusted",
	team,
	season,
	kind,
	amount,
	dilemma: "dilemma-1",
});

const budgetsOf = (facts: readonly Fact[]) => {
	const set = facts.filter(({ type }) => type === "finance.budgetSet").at(-1);
	if (!set) throw new Error("no budgets");
	return set as unknown as Extract<FinanceFact, { type: "finance.budgetSet" }>;
};
const budgetOf = (facts: readonly Fact[], team: string) => {
	const club = budgetsOf(facts).clubs.find((row) => row.team === team);
	if (!club) throw new Error(`no budget of ${team}`);
	return club;
};
const money = (game: Game) =>
	careerFinances.parse(game.query("career.finances", {}));

/** What a career keeps out of its save, live and read back from its facts. */
function expectReopens(game: Game, facts: readonly Fact[]) {
	const { state } = game.session();
	// The file gives the facts back from the start of the last closed season.
	const starts = facts.flatMap(({ type }, n) =>
		type === "season.created" ? [n] : [],
	);
	const back = reread(state, facts.slice(starts.at(-2))).career;
	const live = state.career;
	expect(back?.objectiveChanges).toEqual(live?.objectiveChanges);
	expect(back?.aiBoards).toEqual(live?.aiBoards);
	expect(back?.finances).toEqual(live?.finances);
	expect(back?.objectives).toEqual(live?.objectives);
}

/** Forge, asked for the final, finishes last; Shoal is the user's. */
function losing() {
	const game = careerCore({ fictional: forgeAt(0) });
	const facts = game.send("career.create", {
		team: "shoal",
		content: "fictional",
		seed: 7,
	});
	return { game, facts };
}

/** The same career in its second season, in which boards can sack. */
function closedOne() {
	const { game, facts } = secondSeason(true);
	return { game, facts: facts as Fact[] };
}

describe("the objectives of a club (plan 55, B1)", () => {
	it("are those of its place until a decision changes them", () => {
		const { game } = losing();
		const { career, season } = careerOf(game);
		const objectivesOf = clubObjectives(season, career);
		for (const team of season.graph.teams.keys())
			expect(objectivesOf(team)).toEqual(
				boardObjectives(
					{
						competitions: season.formats,
						teams: [...season.graph.teams.values()],
					},
					team,
				),
			);
	});

	it("change for that club, season and split alone; the last decision counts", () => {
		const { game, facts } = losing();
		const before = clubObjectives(careerOf(game).season, careerOf(game).career);
		decide(game, facts, ...asks(game, "forge", "playoffs"));
		decide(game, facts, ...asks(game, "forge", "top4"));
		const { career, season } = careerOf(game);
		const now = clubObjectives(season, career);
		expect(now("shoal")).toEqual(before("shoal"));
		expect(now("forge")).toEqual({
			...before("forge"),
			objectives: before("forge").objectives.map((asked) =>
				asked.kind === "placement" ? { ...asked, target: "top4" } : asked,
			),
		});
		const later = { ...season, year: season.year + 1 };
		expect(clubObjectives(later, career)("forge")).toEqual(before("forge"));
	});

	it("reach the user's own board at once", () => {
		const { game, facts } = losing();
		decide(game, facts, ...asks(game, "shoal", "notLast"));
		expect(game.query("career.overview", {}).objectives).toMatchObject([
			{ target: "notLast", status: "pending" },
		]);
		expectReopens(game, facts);
	});

	it("say what a club plays for to whoever may join it", () => {
		const { game, facts } = losing();
		const contender = () => {
			const { career, season } = careerOf(game);
			const nobody = { id: "nobody", team: null };
			return prospects({ career, season, day: 0 }, nobody, "forge")
				.titleContender;
		};
		expect(contender()).toBe(true);
		decide(game, facts, ...asks(game, "forge", "top4"));
		expect(contender()).toBe(false);
	});

	it("are what a new manager of the club is asked for", () => {
		const { game, facts } = losing();
		decide(game, facts, ...asks(game, "forge", "top4"));
		change(game, {
			offers: [
				{ offerId: "offer-1", team: "forge", kind: "preseason", expires: 9 },
			],
		});
		const accepted = game.send("career.acceptOffer", { offerId: "offer-1" });
		facts.push(...accepted);
		expect(
			accepted.find(({ type }) => type === "career.objectivesSet"),
		).toMatchObject({ objectives: [{ target: "top4" }] });
		expectReopens(game, facts);
	});

	it("give an AI club the same verdict, trust and budget, closed at any point", () => {
		const { game, facts } = closedOne();
		decide(game, facts, ...asks(game, "forge", "top4"));
		expectReopens(game, facts);
		facts.push(...playToTheEnd(game, "shoal"));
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

	it("sack the AI manager who misses them two seasons running, closed or not", () => {
		const { game, facts } = closedOne();
		const sacked = () =>
			facts.filter(
				({ type, team }) => type === "career.managerLeft" && team === "forge",
			);
		for (const left of [0, 1]) {
			decide(game, facts, ...asks(game, "forge", "final"));
			facts.push(...playToTheEnd(game, "shoal"));
			expect(sacked()).toHaveLength(left);
			expectReopens(game, facts);
			facts.push(...game.send("career.nextSeason", {}));
			expectReopens(game, facts);
		}
		expect(sacked()).toMatchObject([{ reason: "sacked" }]);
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

	it("costs trust as any other, and alone it never sacks", () => {
		const { facts, boards } = raised(false);
		for (const board of boards)
			expect(board).toMatchObject({ trust: 1000, reason: null });
		expect(facts.some(({ type }) => type === "career.managerLeft")).toBe(false);
	});

	it.each([
		["", false],
		[", all it takes in the first year", true],
	] as const)("cuts the budget as any other%s", (_, first) => {
		const { game, facts, missed } = raised(first);
		for (const team of missed) {
			const { base, objectives } = budgetOf(facts, team).transferBudget.parts;
			expect(-objectives).toBe(idiv(base, 2));
		}
		// Its first year is forgiven: the next season starts from full trust.
		if (first)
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

describe("the money of a decision (plan 55, B4 and K6)", () => {
	it("counts at once in the limits the user sees", () => {
		const { game, facts } = losing();
		const before = money(game);
		decide(
			game,
			facts,
			adjusts("shoal", 2026, 5000),
			adjusts("shoal", 2026, -700, "wageCap"),
		);
		const after = money(game);
		expect(after.transferBudget.value).toBe(before.transferBudget.value + 5000);
		expect(after.left.transfers).toBe(before.left.transfers + 5000);
		expect(after.wageCap.value).toBe(before.wageCap.value - 700);
		expect(after.left.wages).toBe(before.left.wages - 700);
		expect(after.adjusted).toEqual([
			{ season: 2026, kind: "transfers", amount: 5000, dilemma: "dilemma-1" },
			{ season: 2026, kind: "wageCap", amount: -700, dilemma: "dilemma-1" },
		]);
		expect(before).not.toHaveProperty("adjusted");
		expectReopens(game, facts);
	});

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
