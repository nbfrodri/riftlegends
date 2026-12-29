import { checkSavedCareer } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import { applyAiVerdicts } from "./ai-boards";
import { boardCareer, departure, scenarios } from "./ai-boards.fixtures";
import { playToTheEnd } from "./career.fixtures";
import { TRUST_MAX } from "./sacking";
import { parseCareer, readCareer } from "./saved-career";

describe.each(scenarios)("after %s", (scenario) => {
	// Its two seasons are played once; each test plays its own from there.
	let board: ReturnType<typeof boardCareer>;
	let session: ReturnType<(typeof board)["game"]["session"]>;
	beforeAll(() => {
		board = boardCareer(scenario);
		session = board.game.session();
	});

	it.each(["never closed", "reopened"] as const)(
		"judges only the AI manager's eligible misses, %s",
		(kind) => {
			const { game, facts, saved } = board;
			const checked = checkSavedCareer(parseCareer(saved));
			if (!checked) throw new Error("invalid career");
			const state =
				kind === "reopened"
					? readCareer(session.state.setup, checked, undefined, facts)
					: session.state;
			game.restore({ ...session, state });
			if (scenario !== "late activation")
				playToTheEnd(game, checked.state.team);
			const forge = game.session().state.career?.aiBoards.get("forge");
			expect(forge?.current.objectives.map(({ met }) => met)).toEqual(
				scenario === "late activation" ? [false, false] : [false],
			);
			expect(forge?.reason).toBeNull();
		},
	);
});

it("waits for a new club verdict after activation, even across other board reviews", async () => {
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
	await fc.assert(
		fc.property(
			fc.integer({ min: 0, max: 2 }),
			fc.nat(10),
			(misses, reviews) => {
				const history = season.slice(0, misses + 1);
				history.push({
					type: "career.sackingEnabled",
					position: (history.at(-1)?.position ?? 0) + 1,
				});
				const { career } = readCareer(setup, checked, undefined, history);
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
	const back = readCareer(state.setup, checked, undefined, facts);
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
	const last = facts
		.map(({ type }) => type)
		.lastIndexOf("competition.stageFinished");
	if (!hired) throw new Error("no takeover");
	const early = [
		...facts.slice(0, last),
		hired,
		...facts.slice(last).filter((fact) => fact !== hired),
	];
	const board = readCareer(
		state.setup,
		checked,
		undefined,
		early,
	).career?.aiBoards.get("forge");
	expect(board?.trust).toBeGreaterThan(0);
	expect(board?.trust).toBeLessThan(10000);
});

it("charges a manager hired before the user moved with the verdicts since", () => {
	const { game, facts, saved } = boardCareer(departure);
	const checked = checkSavedCareer(parseCareer(saved));
	if (!checked) throw new Error("invalid career");
	// As after sacking the user: Forge hires, the split ends, the user moves.
	const isHiring = ({ type, team }: (typeof facts)[number]) =>
		type === "career.managerHired" && team === "forge";
	const rest = facts.filter((fact) => !isHiring(fact));
	const season = rest.findIndex(
		({ type, year }) => type === "season.created" && year === 2027,
	);
	const split = rest.findIndex(
		({ type }, n) => n > season && type === "competition.stageFinished",
	);
	const early = [
		...rest.slice(0, split),
		...facts.filter(isHiring),
		...rest.slice(split),
	];
	const { setup } = game.session().state;
	const forge = (order: typeof facts) =>
		readCareer(setup, checked, undefined, order).career?.aiBoards.get("forge");
	expect(forge(facts)).toMatchObject({ trust: TRUST_MAX });
	expect(forge(early)?.current).toEqual(forge(facts)?.current);
	expect(forge(early)?.trust).toBeLessThan(TRUST_MAX);
});
