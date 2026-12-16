import { describe, expect, it } from "vitest";
import { careerCore } from "./career.fixtures";

// #1429: `career.nextSeason` opens the next year only after the final stop.
// The career that plays two seasons is in `career-next-season.test.ts`.

const wrongAction = { ok: false, error: { code: "wrong-action" } };

describe("career.nextSeason before the final stop", () => {
	it("has no season to close before the career", () => {
		expect(careerCore().attempt("career.nextSeason", {})).toMatchObject(
			wrongAction,
		);
	});

	it("does not close a season that is still being played", () => {
		const game = careerCore();
		game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 3,
		});
		const before = game.session();
		expect(game.attempt("career.nextSeason", {})).toMatchObject(wrongAction);
		expect(game.session()).toBe(before);
	});
});
