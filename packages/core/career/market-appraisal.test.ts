import { MARKET_VALUE, marketAppraisal } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { careerCore } from "./career.fixtures";
import {
	careerOf,
	change,
	type MarketGame,
	marketCareer,
} from "./market.fixtures";
import { playerRow } from "./market-views.fixtures";
import { staffMarket } from "./staff-market.fixtures";

// Plan 30, U6 (#1677): the `market.appraisal` query says who estimates a value
// and why, and nothing that the range does not already tell.

const appraisalOf = (
	game: MarketGame,
	person: { player: string } | { staff: string },
) => marketAppraisal.nullable().parse(game.query("market.appraisal", person));

describe("market.appraisal", () => {
	it("names the user's best analyst, and nobody without one", () => {
		const game = staffMarket();
		expect(appraisalOf(game, { player: "shoal-mid" })?.by).toBe("cy");
		expect(appraisalOf(game, { staff: "gus" })?.by).toBe("cy");
		game.send("staff.release", { staff: "cy" });
		expect(appraisalOf(game, { player: "shoal-mid" })?.by).toBeNull();
	});

	it("says why: a player's level and league, and the post of the staff", () => {
		const game = staffMarket();
		const partsOf = (person: Parameters<typeof appraisalOf>[1]) =>
			appraisalOf(game, person)?.reasons.map(({ part }) => part);
		expect(partsOf({ player: "shoal-mid" })).toEqual(
			expect.arrayContaining(["level", "league"]),
		);
		expect(partsOf({ staff: "gus" })).toEqual(["level", "post", "league"]);
	});

	it("reads the post they hold, not the one they are known for", () => {
		const game = staffMarket();
		const post = () =>
			appraisalOf(game, { staff: "cy" })?.reasons.find(
				({ part }) => part === "post",
			);
		expect(post()).toMatchObject({ effect: "down" });
		game.send("staff.assign", {
			team: "forge",
			post: { role: "headCoach" },
			person: "cy",
		});
		expect(post()).toMatchObject({ effect: "up" });
	});

	it("a free agent's league is his home's, not the user's", () => {
		const game = marketCareer({ free: true });
		const league = () =>
			appraisalOf(game, { player: "shoal-sub" })?.reasons.find(
				({ part }) => part === "league",
			);
		expect(league()).toMatchObject({ effect: "up" });
		const { season } = careerOf(game);
		if (!season.season) throw new Error("no season");
		const { graph } = season.season;
		const shoal = graph.teams.get("shoal" as never);
		if (!shoal) throw new Error("no club");
		const teams = new Map(graph.teams).set("shoal" as never, {
			...shoal,
			competition: "LFL" as never,
		});
		change(game, {
			season: {
				...season,
				season: { ...season.season, graph: { ...graph, teams } },
			},
		});
		expect(league()).toMatchObject({ effect: "down", weight: 3 });
	});

	it("does not say where in the range the value is", () => {
		const games = [7, 8, 9].map((seed) => marketCareer({ seed }));
		const ranges = games.map((game) => playerRow(game, "shoal-mid")?.value);
		expect(new Set(ranges.map((range) => range?.min)).size).toBeGreaterThan(1);
		const [first, ...others] = games.map((game) =>
			appraisalOf(game, { player: "shoal-mid" }),
		);
		for (const other of others) expect(other).toEqual(first);
	});

	it("answers null for someone the season does not have", () => {
		const game = marketCareer();
		expect(appraisalOf(game, { player: "nobody" })).toBeNull();
		expect(appraisalOf(game, { staff: "nobody" })).toBeNull();
		expect(appraisalOf(careerCore(), { player: "shoal-mid" })).toBeNull();
	});

	it("still answers a user without a club, who has no analyst", () => {
		const game = staffMarket();
		change(game, { sacked: { season: 2026, reason: "trust" as never } });
		expect(appraisalOf(game, { player: "shoal-mid" })?.by).toBeNull();
	});
});

it("no other part moves a value yet: it would need its own reason", () => {
	expect(new Set(Object.values(MARKET_VALUE.role))).toEqual(new Set([10_000]));
});
