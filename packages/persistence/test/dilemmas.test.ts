import { join } from "node:path";
import { checkSavedCareer } from "@rift-legends/contracts";
import { parseCareer } from "@rift-legends/core";
import { expect, it } from "vitest";
import { DILEMMAS } from "../../core/career/dilemmas/catalogue";
import {
	answer,
	askedCareer,
	openOf,
	untilAsked,
} from "../../core/career/dilemmas/cycle.fixtures";
import { careerOf, change } from "../../core/career/prestige.fixtures";
import { careerContent, saveCareer } from "../../core/career/saved-career";
import { createCareer, openCareer } from "../index";
import { meta, tempDir } from "./toy";

// Plan 55, K1 (#2087): the career file keeps the open decision and what an
// answer left pending, and the mail keeps its message.

const dir = tempDir();

it("gives back the open decision, and then the promise and its message", () => {
	const game = askedCareer({ rows: DILEMMAS });
	const { objectives } = careerOf(game).career;
	change(game, {
		objectives: objectives.map((objective) =>
			objective.kind === "placement"
				? { ...objective, target: "notLast" }
				: objective,
		),
	});
	untilAsked(game);
	const { id } = openOf(game);
	/** What the file of the career has now. */
	const filed = (name: string) => {
		const { state, position } = game.session();
		const { state: saved, series } = saveCareer(state);
		const path = join(dir(), `${name}.sqlite`);
		createCareer(path, {
			meta,
			content: careerContent(state),
			record: {
				position,
				last: { expectedPosition: 0, key: "", facts: game.told as never },
				state: saved,
				series,
				gameDate: "2026-12-31",
			},
		}).close();
		const store = openCareer(path);
		const loaded = store.load();
		const mail = store.mailRows(undefined, 100);
		const all = [...loaded.closedSeries, ...loaded.series];
		const checked = checkSavedCareer(parseCareer({ ...loaded, series: all }));
		store.close();
		return {
			dilemmas: checked?.state.dilemmas,
			letters: mail.filter(({ kind }) => kind === "dilemma"),
		};
	};
	const asked = filed("asked");
	expect(asked.dilemmas).toEqual(careerOf(game).career.dilemmas);
	expect(asked.dilemmas?.open?.id).toBe(id);
	expect(asked.letters).toEqual([]);
	answer(game, "no-advance");
	const answered = filed("answered");
	expect(answered.dilemmas).toEqual(careerOf(game).career.dilemmas);
	expect(answered.dilemmas?.promises).toMatchObject([{ dilemma: id }]);
	expect(answered.letters).toMatchObject([{ team: "forge" }]);
});
