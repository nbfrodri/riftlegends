import { financeFacts } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import {
	careerFolder,
	client,
	type Fact,
	forge,
	player,
} from "./career.fixtures";
import { frozen, placeFrozen } from "./frozen.fixtures";

// #2014 (plan 30, D3): a career that an earlier build saved never moved its
// fans. It opens and plays on with what each seed brings in, and the first
// preseason this build opens moves them.

const { folder, host } = careerFolder();

function budgetsIn(facts: readonly Fact[]) {
	const [set] = facts
		.filter(({ type }) => type === "finance.budgetSet")
		.map((fact) => financeFacts.schema.parse(fact));
	if (set?.type !== "finance.budgetSet") throw new Error("no budgets");
	return set.clubs;
}

it.each(frozen)(
	"%s plays on and moves its fans in its next preseason",
	(name) => {
		const game = client(host({ packaged: false }));
		const id = placeFrozen(folder(), name);
		expect(game.attempt("career.load", { id }).ok).toBe(true);
		const before = game.query("career.finances", {});
		const { step } = player(forge.team, 1, 50);
		while (step(game));
		expect(game.query("career.finances", {})).toMatchObject({
			income: before.income,
		});

		const clubs = budgetsIn(game.send("career.nextSeason", {}));
		const opening = clubs.map(({ income, fans }) => {
			if (!fans) throw new Error("The fans did not move");
			const parts = Object.values(fans.parts);
			return {
				place: fans.previousPlace,
				fans: income.parts.fans - parts.reduce((sum, part) => sum + part, 0),
			};
		});
		// It starts from its seeds: a place each, and the first had the most.
		const byPlace = opening.sort((a, b) => a.place - b.place);
		expect(byPlace.map(({ place }) => place)).toEqual(
			clubs.map((_, i) => i + 1),
		);
		expect(byPlace.map(({ fans }) => fans)).toEqual(
			byPlace.map(({ fans }) => fans).sort((a, b) => b - a),
		);
		const total = (fans: readonly number[]) => fans.reduce((a, b) => a + b, 0);
		expect(total(clubs.map(({ income }) => income.parts.fans))).toBe(
			total(byPlace.map(({ fans }) => fans)),
		);
		expect(clubs.some(({ fans }) => fans?.parts.result)).toBe(true);
	},
);
