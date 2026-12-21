import { join } from "node:path";
import { checkSavedCareer } from "@rift-legends/contracts";
import { parseCareer, readCareer } from "@rift-legends/core";
import { expect, it } from "vitest";
import { boardCareer, scenarios } from "../../core/career/ai-boards.fixtures";
import { createCareer, openCareer } from "../index";
import { meta, tempDir } from "./toy";

const dir = tempDir();

const cases = [...scenarios, "vacancy"] as const;
it.each(cases)("reopens the AI board after %s", (scenario) => {
	const { game, facts, saved } = boardCareer(scenario);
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
	const { state } = game.session();
	const back = readCareer(state.setup, checked, loaded.boardFacts);
	const board = back.career?.aiBoards.get("forge");
	if (scenario === "vacancy") {
		const left = facts.filter(({ type }) => type === "career.managerLeft");
		expect(left).toMatchObject([{ team: "forge", reason: "sacked" }]);
		expect(
			back.career?.managers.find(({ id }) => id === left[0]?.manager)?.team,
		).toBeNull();
		expect(back.career?.managers).toEqual(state.career?.managers);
	}
	expect(board?.previous).toBeUndefined();
	expect(board?.reason).toBeNull();
	expect(back.career?.aiBoards).toEqual(state.career?.aiBoards);
	if (scenario === "two moves") {
		// A save from before the fix still carries Forge's original start year.
		const managers = checked.state.managers?.map((manager) => ({
			...manager,
			since: 2026,
		}));
		const old = { ...checked, state: { ...checked.state, managers } };
		const reopened = readCareer(state.setup, old, loaded.boardFacts).career;
		expect(reopened?.managers).toEqual(state.career?.managers);
		expect(reopened?.aiBoards).toEqual(state.career?.aiBoards);
	}
});
