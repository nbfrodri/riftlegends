import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { checkSavedCareer } from "@rift-legends/contracts";
import { parseCareer, readCareer } from "@rift-legends/core";
import { expect, it, vi } from "vitest";
import {
	boardCareer,
	departure,
	scenarios,
	vacancies,
} from "../../core/career/ai-boards.fixtures";
import { createCareer, openCareer } from "../index";
import { meta, tempDir } from "./toy";

const dir = tempDir();

type Played = ReturnType<typeof boardCareer>;

/** Saves the career with `facts` and reads it back from its file. */
function reopen({ saved }: Played, facts: Played["facts"]) {
	const path = join(dir(), "board.sqlite");
	createCareer(path, {
		meta,
		content: saved.content,
		record: {
			position: facts.length,
			last: { expectedPosition: 0, key: "", facts },
			state: saved.state,
			series: saved.series,
			gameDate: "2027-12-31",
		},
	}).close();
	const store = openCareer(path);
	const loaded = store.load();
	store.close();
	const checked = checkSavedCareer(parseCareer(loaded));
	if (!checked) throw new Error("invalid career");
	return { checked, boardFacts: loaded.boardFacts };
}

const cases = [...scenarios, ...vacancies, departure] as const;
it.each(cases)("reopens the AI board after %s", (scenario) => {
	const played = boardCareer(scenario);
	const { game, facts } = played;
	const { checked, boardFacts } = reopen(played, facts);
	const { state } = game.session();
	const back = readCareer(state.setup, checked, boardFacts);
	const board = back.career?.aiBoards.get("forge");
	// Only the current season's hirings are read back.
	const types = boardFacts.map(({ type }) => type);
	expect(types.slice(0, types.lastIndexOf("season.created"))).not.toContain(
		"career.managerHired",
	);
	if (scenario === "vacancy") {
		const left = facts.filter(({ type }) => type === "career.managerLeft");
		expect(left).toMatchObject([{ team: "forge", reason: "sacked" }]);
		expect(
			back.career?.managers.find(({ id }) => id === left[0]?.manager)?.team,
		).toBeNull();
		expect(back.career?.managers).toEqual(state.career?.managers);
		// Its successor, hired in the same block, is another one.
		const hired = facts.filter(({ type }) => type === "career.managerHired");
		expect(hired).toMatchObject([{ team: "forge" }]);
		expect(hired[0]?.manager).not.toBe(left[0]?.manager);
	}
	if (scenario === "open vacancy") {
		expect(board?.dismissed).toBeDefined();
		expect(board?.dismissed).toBe(
			facts.find(({ type }) => type === "career.managerLeft")?.manager,
		);
	}
	expect(board?.previous).toBeUndefined();
	expect(board?.reason).toBeNull();
	expect(back.career?.aiBoards).toEqual(state.career?.aiBoards);
});

/** The facts of a save from before the takeovers (#1761), which had none. */
const withoutTakeovers = (facts: Played["facts"]) =>
	facts
		.filter(
			({ type, reason }) =>
				type !== "career.managerHired" &&
				type !== "career.vacancyOpened" &&
				!(type === "career.managerLeft" && reason === "replaced"),
		)
		.map((fact, position) => ({ ...fact, position }));

it.each([
	["two moves", 2028],
	[departure, 2027],
] as const)(
	"reopens a save from before the takeovers after %s",
	(scenario, left) => {
		const played = boardCareer(scenario);
		const { state } = played.game.session();
		const { checked, boardFacts } = reopen(
			played,
			withoutTakeovers(played.facts),
		);
		// Every club still has its first manager, the user's too, with its
		// original start year.
		const clubs = ["breakwater", "forge"];
		const managers = checked.state.managers
			?.filter(({ id }) => /^manager-\d$/.test(id))
			.map((manager, n) => ({
				...manager,
				team: clubs[n] ?? manager.team,
				since: 2026,
			}));
		const old = { ...checked, state: { ...checked.state, managers } };
		const reopened = readCareer(state.setup, old, boardFacts).career;
		expect(reopened?.managers.map(({ team }) => team)).toEqual([
			null,
			"forge",
			managers?.[2]?.team,
		]);
		expect(reopened?.managers[1]?.since).toBe(left);
		if (scenario === departure)
			expect(reopened?.aiBoards.get("forge")).toMatchObject({
				current: { objectives: [{ met: false }] },
				trust: 10_000,
				reason: null,
			});
		expect(reopened?.aiBoards).toEqual(state.career?.aiBoards);
	},
);

// A real season leaves about 140,000 facts: reading them all again for each
// one takes minutes, so a career of several seasons would not open (#1948).
it("reads where the current season starts once, not once per fact", () => {
	const prepare = vi.spyOn(DatabaseSync.prototype, "prepare");
	const played = boardCareer(departure);
	reopen(played, played.facts);
	const sql = prepare.mock.calls
		.map(([text]) => text)
		.find((text) => text.includes("boundary"));
	prepare.mockRestore();
	if (!sql) throw new Error("The career rebuilt no board");
	const store = new DatabaseSync(join(dir(), "board.sqlite"));
	const plan = store
		.prepare(`EXPLAIN QUERY PLAN ${sql}`)
		.all()
		.map(({ detail }) => detail);
	store.close();
	expect(plan).toContain("MATERIALIZE boundary");
});
