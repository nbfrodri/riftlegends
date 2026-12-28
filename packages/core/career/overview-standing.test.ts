import { careerViews } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import type { Career } from "./career";
import { careerCore, type Fact } from "./career.fixtures";
import { toNextSeries } from "./continue.fixtures";
import { reputationOfFacts } from "./reputation-facts";

// Plan 14 §6 (#1104): what the screens of the sacking read of
// `career.overview` besides the trust: the reputation with its parts, whether
// the board can sack this year and whether an old career can turn it on.

function newCareer(over: Partial<Career> = {}) {
	const game = careerCore();
	const facts = game.send("career.create", {
		team: "forge",
		content: "fictional",
		seed: 2,
	});
	const session = game.session();
	const { career } = session.state;
	if (!career) throw new Error("no career");
	game.restore({
		...session,
		state: { ...session.state, career: { ...career, ...over } },
	});
	const overview = () =>
		careerViews.overview.parse(game.query("career.overview", {}));
	return { game, facts, overview };
}

describe("the manager's standing in career.overview (#1104)", () => {
	it("gives the reputation of the facts, its parts and their share", () => {
		const { facts, overview } = newCareer();
		const { reputation } = overview();
		const { value, parts } = reputationOfFacts(facts);
		expect(reputation).toEqual({
			value,
			seasons: 0,
			parts: {
				placements: { points: parts.placements.points, max: 4000 },
				titles: { points: parts.titles.points, max: 3000 },
				level: { points: parts.level.points, max: 3000 },
			},
		});
	});

	it("says the first year with a club is protected, and no later one", () => {
		expect(newCareer().overview().board?.protected).toBe(true);
		const later = newCareer({ history: [{ season: 2025, objectives: [] }] });
		expect(later.overview().board?.protected).toBe(false);
	});

	it("offers the option once, only to a career saved before it", () => {
		expect(newCareer().overview()).not.toHaveProperty("canEnableSacking");
		const off = newCareer({ sacking: false });
		expect(off.overview()).not.toHaveProperty("canEnableSacking");
		const old = newCareer({ sacking: false, sackingChosen: false });
		expect(old.overview().canEnableSacking).toBe(true);
		old.game.send("career.enableSacking", {});
		expect(old.overview()).not.toHaveProperty("canEnableSacking");
		expect(old.overview().board).toBeDefined();
	});

	it("says the user's series waits, until it is played, also once restored", () => {
		const { game, overview } = newCareer();
		expect(overview()).not.toHaveProperty("seriesPending");
		toNextSeries(game);
		let waiting: Fact | undefined;
		while (!waiting)
			waiting = game
				.send("season.playDay", { day: game.query("season.overview", {}).day })
				.find(({ type }) => type === "competition.seriesPending");
		expect(overview().seriesPending).toBe(true);
		game.restore(game.session());
		expect(overview().seriesPending).toBe(true);
		game.send("season.simulateSeries", { series: waiting.series });
		expect(overview()).not.toHaveProperty("seriesPending");
	});
});
