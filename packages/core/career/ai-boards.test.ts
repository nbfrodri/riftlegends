import { checkSavedCareer } from "@rift-legends/contracts";
import fc from "fast-check";
import { expect, it } from "vitest";
import { applyAiVerdicts } from "./ai-boards";
import { boardCareer, scenarios } from "./ai-boards.fixtures";
import { playToTheEnd } from "./career.fixtures";
import { parseCareer, readCareer } from "./saved-career";

it.each(scenarios)(
	"judges only the AI manager's eligible misses after %s",
	(scenario) => {
		const { game, facts, saved } = boardCareer(scenario);
		const session = game.session();
		const checked = checkSavedCareer(parseCareer(saved));
		if (!checked) throw new Error("invalid career");
		const back = readCareer(session.state.setup, checked, facts);
		for (const state of [session.state, back]) {
			game.restore({ ...session, state });
			if (scenario !== "late activation")
				playToTheEnd(game, checked.state.team);
			const board = game.session().state.career?.aiBoards.get("forge");
			expect(board?.current.objectives.map(({ met }) => met)).toEqual(
				scenario === "late activation" ? [false, false] : [false],
			);
			expect(board?.reason).toBeNull();
		}
	},
);

it("waits for a new club verdict after activation, even across other board reviews", () => {
	const { game, facts, saved } = boardCareer("late activation");
	const { setup } = game.session().state;
	const checked = checkSavedCareer(parseCareer(saved));
	if (!checked) throw new Error("invalid career");
	const start = facts.findIndex(
		(fact) => fact.type === "season.created" && fact.year === 2027,
	);
	const season = facts
		.slice(start)
		.filter(
			(fact) =>
				fact.type === "season.created" ||
				fact.type === "competition.stageFinished",
		);
	expect(season).toHaveLength(3);
	fc.assert(
		fc.property(
			fc.integer({ min: 0, max: 2 }),
			fc.nat(10),
			(misses, reviews) => {
				const history = season.slice(0, misses + 1);
				history.push({
					type: "career.sackingEnabled",
					position: (history.at(-1)?.position ?? 0) + 1,
				});
				const { career } = readCareer(setup, checked, history);
				if (!career) throw new Error("no career");
				let aiBoards = career.aiBoards;
				for (let i = 0; i < reviews; i++) {
					const result = applyAiVerdicts(
						{ ...career, aiBoards },
						career.season.season,
					);
					expect(result.facts).toEqual([]);
					expect(result.managers).toEqual(career.managers);
					aiBoards = result.aiBoards;
				}
				expect(aiBoards.get("forge")?.reason).toBe(
					misses === 2 ? null : "grave",
				);
			},
		),
	);
});

it("does not charge a new manager for the verdicts before it (plan 52, §4.5)", () => {
	const { game, facts, saved } = boardCareer("vacancy");
	const { state } = game.session();
	const checked = checkSavedCareer(parseCareer(saved));
	if (!checked) throw new Error("invalid career");
	const back = readCareer(state.setup, checked, facts);
	const hired = facts.find(({ type }) => type === "career.managerHired");
	for (const { career } of [state, back]) {
		expect(career?.managers.find(({ team }) => team === "forge")?.id).toBe(
			hired?.manager,
		);
		const board = career?.aiBoards.get("forge");
		// Both misses stay with the club and none with its manager.
		expect(board?.current.objectives.map(({ met }) => met)).toEqual([
			false,
			false,
		]);
		expect(board?.trust).toBe(10000);
	}
	// Appointed between the two verdicts, it answers for the second alone.
	const verdict = facts.findLastIndex(
		({ type }) => type === "competition.stageFinished",
	);
	const early = [
		...facts.slice(0, verdict),
		{ ...hired, position: facts[verdict]?.position } as (typeof facts)[number],
		...facts.slice(verdict),
	].filter(
		(fact, n, all) => fact.type !== "career.managerHired" || n < all.length - 1,
	);
	const board = readCareer(state.setup, checked, early).career?.aiBoards.get(
		"forge",
	);
	expect(board?.trust).toBeGreaterThan(0);
	expect(board?.trust).toBeLessThan(10000);
});
