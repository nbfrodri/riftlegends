import { beforeAll, describe, expect, it } from "vitest";
import { badYear, boardCareer } from "./ai-boards.fixtures";
import { impatientClubs } from "./board-view";

// Plan 22, N1 (#2043): the day a manager comes to be in danger is saved.

const positionsOf = (facts: readonly { type: string }[], type: string) =>
	facts.flatMap((fact, index) => (fact.type === type ? [index] : []));

describe("a manager who comes to be in danger", () => {
	let bad: ReturnType<typeof boardCareer>;
	let calm: ReturnType<typeof boardCareer>;
	beforeAll(() => {
		bad = boardCareer(badYear);
	});
	beforeAll(() => {
		calm = boardCareer("disabled season");
	});

	it("is told once, of an AI club whose board says so", () => {
		const { facts, game } = bad;
		const told = facts.filter(({ type }) => type === "career.managerInDanger");
		expect(told).toContainEqual(
			expect.objectContaining({
				team: "forge",
				trust: expect.any(Number),
				nextMissSacks: expect.any(Boolean),
			}),
		);
		const pairs = told.map(({ team, manager }) => `${team} ${manager}`);
		expect(new Set(pairs).size).toBe(pairs.length);
		const { career } = game.session().state;
		if (!career?.season.season) throw new Error("no season");
		const clubs = [...impatientClubs(career, career.season.season)];
		expect(clubs).toContain("forge");
		expect(told.map(({ team }) => team)).toEqual(expect.arrayContaining(clubs));
		// Never of the user's own club, which has its own confidence meter.
		expect(told.map(({ team }) => team)).not.toContain(career.team);
		// Only a verdict or a new season changes it.
		const [first = -1] = positionsOf(facts, "career.managerInDanger");
		const verdicts = positionsOf(facts, "career.objectiveResolved");
		expect(first).toBeGreaterThan(verdicts[0] ?? Infinity);
	});

	it("is not told in a career without sackings", () => {
		expect(positionsOf(calm.facts, "career.managerInDanger")).toEqual([]);
	});
});
