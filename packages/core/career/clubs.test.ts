import { careerViews } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { packagedDraftContent, packagedMatchContent } from "../content";
import { CONTENT_VERSION } from "../version";
import { careerCore } from "./career.fixtures";

// Plan 28 §6 (#2007), with the fictional content: no staff, no photos and no
// contracts of its own.

const teams = (game: ReturnType<typeof careerCore>) =>
	careerViews.teams.parse(game.query("career.teams", { content: "fictional" }))
		.leagues[0]?.teams ?? [];

describe("the clubs of a content set without staff (#2007)", () => {
	it("lists who plays for each club and its money, with no staff", () => {
		const [forge] = teams(careerCore());
		expect(forge?.starters.map(({ role }) => role)).toEqual([
			"top",
			"jungle",
			"mid",
			"bot",
			"support",
		]);
		expect(forge?.staff).toEqual([]);
		expect(forge?.money.wageLimit.cap).toBeGreaterThan(0);
	});

	it("puts whoever the lineup leaves out among the substitutes", () => {
		const [top] = packagedDraftContent.players;
		if (!top) throw new Error("no players");
		const rated = packagedMatchContent.players.find(({ id }) => id === top.id);
		if (!rated) throw new Error("no attributes");
		const game = careerCore({
			fictional: () => ({
				version: CONTENT_VERSION,
				content: {
					...packagedDraftContent,
					// First in the content, as a substitute: the starter still plays.
					players: [
						{ ...top, id: "benched", sub: true },
						...packagedDraftContent.players,
					],
				},
				match: {
					...packagedMatchContent,
					players: [
						...packagedMatchContent.players,
						{ ...rated, id: "benched" },
					],
				},
			}),
		});
		const club = teams(game).find(({ id }) => id === top.team);
		expect(club?.starters.map(({ id }) => id)).toContain(top.id);
		expect(club?.substitutes.map(({ id }) => id)).toEqual(["benched"]);
	});

	it("creates no career to answer", () => {
		const game = careerCore();
		const before = game.session();
		teams(game);
		expect(game.session()).toBe(before);
		expect(game.query("career.overview", {})).toBeNull();
	});
});
