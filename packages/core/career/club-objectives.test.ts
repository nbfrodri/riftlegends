import { describe, expect, it } from "vitest";
import { clubObjectives } from "./club-objectives";
import {
	adjusts,
	asks,
	decide,
	expectReopens,
	losing,
	money,
} from "./club-objectives.fixtures";
import { prospects } from "./market-people";
import { boardObjectives } from "./objectives";
import { careerOf, change } from "./prestige.fixtures";

// Plan 55, B1 and B4 (#2086): the objectives of a club are those of its place
// plus what its decisions changed, and everyone reads them from one function;
// the money of a decision counts at once. What takes whole seasons is in
// `club-objectives-seasons.test.ts`.

describe("the objectives of a club (plan 55, B1)", () => {
	it("are those of its place until a decision changes them", () => {
		const { game } = losing();
		const { career, season } = careerOf(game);
		const objectivesOf = clubObjectives(season, career);
		for (const team of season.graph.teams.keys())
			expect(objectivesOf(team)).toEqual(
				boardObjectives(
					{
						competitions: season.formats,
						teams: [...season.graph.teams.values()],
					},
					team,
				),
			);
	});

	it("change for that club, season and split alone; the last decision counts", () => {
		const { game, facts } = losing();
		const before = clubObjectives(careerOf(game).season, careerOf(game).career);
		decide(game, facts, ...asks(game, "forge", "playoffs"));
		decide(game, facts, ...asks(game, "forge", "top4"));
		const { career, season } = careerOf(game);
		const now = clubObjectives(season, career);
		expect(now("shoal")).toEqual(before("shoal"));
		expect(now("forge")).toEqual({
			...before("forge"),
			objectives: before("forge").objectives.map((asked) =>
				asked.kind === "placement" ? { ...asked, target: "top4" } : asked,
			),
		});
		const later = { ...season, year: season.year + 1 };
		expect(clubObjectives(later, career)("forge")).toEqual(before("forge"));
	});

	it("reach the user's own board at once", () => {
		const { game, facts } = losing();
		decide(game, facts, ...asks(game, "shoal", "notLast"));
		expect(game.query("career.overview", {}).objectives).toMatchObject([
			{ target: "notLast", status: "pending" },
		]);
		expectReopens(game, facts);
	});

	it("say what a club plays for to whoever may join it", () => {
		const { game, facts } = losing();
		const contender = () => {
			const { career, season } = careerOf(game);
			const nobody = { id: "nobody", team: null };
			return prospects({ career, season, day: 0 }, nobody, "forge")
				.titleContender;
		};
		expect(contender()).toBe(true);
		decide(game, facts, ...asks(game, "forge", "notLast"));
		expect(contender()).toBe(false);
	});

	it("are what a new manager of the club is asked for", () => {
		const { game, facts } = losing();
		decide(game, facts, ...asks(game, "forge", "top4"));
		change(game, {
			offers: [
				{ offerId: "offer-1", team: "forge", kind: "preseason", expires: 9 },
			],
		});
		const accepted = game.send("career.acceptOffer", { offerId: "offer-1" });
		facts.push(...accepted);
		expect(
			accepted.find(({ type }) => type === "career.objectivesSet"),
		).toMatchObject({ objectives: [{ target: "top4" }] });
		expectReopens(game, facts);
	});
});

describe("the money of a decision (plan 55, B4 and K6)", () => {
	it("counts at once in the limits the user sees", () => {
		const { game, facts } = losing();
		const before = money(game);
		decide(
			game,
			facts,
			adjusts("shoal", 2026, 5000),
			adjusts("shoal", 2026, -700, "wageCap"),
		);
		const after = money(game);
		expect(after.transferBudget.value).toBe(before.transferBudget.value + 5000);
		expect(after.left.transfers).toBe(before.left.transfers + 5000);
		expect(after.wageCap.value).toBe(before.wageCap.value - 700);
		expect(after.left.wages).toBe(before.left.wages - 700);
		expect(after.adjusted).toEqual([
			{ season: 2026, kind: "transfers", amount: 5000, dilemma: "dilemma-1" },
			{ season: 2026, kind: "wageCap", amount: -700, dilemma: "dilemma-1" },
		]);
		expect(before).not.toHaveProperty("adjusted");
		expectReopens(game, facts);
	});
});
