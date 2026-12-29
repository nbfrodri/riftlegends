import { join } from "node:path";
import { checkSavedCareer } from "@rift-legends/contracts";
import { parseCareer, readCareer } from "@rift-legends/core";
import { beforeAll, expect, it } from "vitest";
import { secondSeason } from "../../core/career/ai-boards.fixtures";
import {
	careerCore,
	type Fact,
	forgeAt,
} from "../../core/career/career.fixtures";
import { withObjectiveChanges } from "../../core/career/club-objectives";
import { careerOf, change } from "../../core/career/prestige.fixtures";
import { careerContent, saveCareer } from "../../core/career/saved-career";
import { createCareer, openCareer } from "../index";
import { meta, tempDir } from "./toy";

// Plan 55, B1 and B4 (#2086): the save keeps neither what a decision changed
// in a club's objectives nor its money. The file gives their facts back, in the
// first season too, which has no closed one behind it.

const dir = tempDir();

function firstSeason() {
	const game = careerCore({ fictional: forgeAt(0) });
	const facts = game.send("career.create", {
		team: "shoal",
		content: "fictional",
		seed: 7,
	});
	return { game, facts, archived: [] };
}

const opened = () => ({ first: firstSeason(), second: secondSeason(true) });
let seasons: ReturnType<typeof opened>;
beforeAll(() => {
	seasons = opened();
});

it.each([
	["first", 2026],
	["second", 2027],
] as const)(
	"reads back the decisions of a club in the %s season",
	(name, year) => {
		const { game, facts: before, archived } = seasons[name];
		const decision = { team: "forge", season: year, dilemma: "dilemma-1" };
		const changed: Fact = {
			type: "career.objectiveChanged",
			...decision,
			objective: "rift-league",
			target: "top4",
		};
		const money = [year, year + 1].map((season) => ({
			type: "finance.adjusted",
			...decision,
			season,
			kind: "transfers",
			amount: -5000,
		}));
		game.move(...money);
		change(game, withObjectiveChanges(careerOf(game).career, [changed]));
		const facts = [...before, changed, ...money].map((fact, position) => ({
			...fact,
			position,
		}));
		const { state } = game.session();
		const saved = saveCareer(state);
		const path = join(dir(), "decisions.sqlite");
		createCareer(path, {
			meta,
			content: careerContent(state),
			record: {
				position: facts.length,
				last: { expectedPosition: 0, key: "", facts },
				state: saved.state,
				series: [...archived, ...saved.series],
				gameDate: "2027-12-31",
			},
		}).close();
		const store = openCareer(path);
		const loaded = store.load();
		const series = [...loaded.closedSeries, ...loaded.series];
		store.close();
		const checked = checkSavedCareer(parseCareer({ ...loaded, series }));
		if (!checked) throw new Error("invalid career");
		const back = readCareer(
			state.setup,
			checked,
			loaded.careerSeed,
			loaded.boardFacts,
			[],
			loaded.financeFacts,
		).career;
		expect(back?.objectiveChanges).toHaveLength(1);
		expect(back?.finances?.adjustments).toHaveLength(2);
		expect(back?.objectiveChanges).toEqual(state.career?.objectiveChanges);
		expect(back?.finances).toEqual(state.career?.finances);
		expect(back?.aiBoards).toEqual(state.career?.aiBoards);
	},
);
