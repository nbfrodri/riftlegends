import { careerFinances, type FinanceFact } from "@rift-legends/contracts";
import { expect } from "vitest";
import { secondSeason } from "./ai-boards.fixtures";
import { careerCore, type Fact, forgeAt, reread } from "./career.fixtures";
import { clubObjectives, withObjectiveChanges } from "./club-objectives";
import { careerOf, change, type Game } from "./prestige.fixtures";

// The decisions of a club as facts (plan 55, #2086). Nothing emits them yet
// (#2087), so they are built here.

type Target = "final" | "top4" | "top6" | "playoffs" | "notLast";

/** Gives the career the facts of a decision, as its command will. */
export function decide(game: Game, facts: Fact[], ...decided: Fact[]) {
	const money = decided.filter(({ type }) => type.startsWith("finance."));
	game.move(...money);
	const { career } = careerOf(game);
	change(game, withObjectiveChanges(career, decided));
	for (const fact of decided) facts.push({ ...fact, position: facts.length });
}

/** The board of `team` asks for `target` in every split of the season. */
export function asks(game: Game, team: string, target: Target): Fact[] {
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

export const adjusts = (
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

export const budgetsOf = (facts: readonly Fact[]) => {
	const set = facts.filter(({ type }) => type === "finance.budgetSet").at(-1);
	if (!set) throw new Error("no budgets");
	return set as unknown as Extract<FinanceFact, { type: "finance.budgetSet" }>;
};
export const budgetOf = (facts: readonly Fact[], team: string) => {
	const club = budgetsOf(facts).clubs.find((row) => row.team === team);
	if (!club) throw new Error(`no budget of ${team}`);
	return club;
};
export const money = (game: Game) =>
	careerFinances.parse(game.query("career.finances", {}));

/** What a career keeps out of its save, live and read back from its facts. */
export function expectReopens(game: Game, facts: readonly Fact[]) {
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
export function losing() {
	const game = careerCore({ fictional: forgeAt(0) });
	const facts = game.send("career.create", {
		team: "shoal",
		content: "fictional",
		seed: 7,
	});
	return { game, facts };
}

/** The same career in its second season, in which boards can sack. */
export function closedOne() {
	const { game, facts } = secondSeason(true);
	return { game, facts: facts as Fact[] };
}
