import { careerViews, competitionViews } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { seasonBody } from "../competition/exhibition";
import type { SeasonContent } from "../competition/handlers";
import { loadRealContent, packagedMatchContent } from "../content";
import { careerCore, playToTheEnd } from "./career.fixtures";
import { boardObjectives } from "./objectives";

// Plan 14, E1 and I1: `career.teams` lists the teams to pick with what their
// board would ask, and `career.overview` is the career's home.

const fictional = seasonBody("fictional", { match: packagedMatchContent });

const teams = (game: ReturnType<typeof careerCore>, content: string) =>
	careerViews.teams.parse(game.query("career.teams", { content }));
const overview = (game: ReturnType<typeof careerCore>) =>
	careerViews.overview.parse(game.query("career.overview", {}));

describe("career.teams (E1)", () => {
	it("lists the fictional league's teams by rank, with their objectives", () => {
		const view = teams(careerCore(), "fictional");
		expect(view.leagues.map(({ id }) => id)).toEqual(["rift-league"]);
		const [league] = view.leagues;
		expect(league?.teams.map(({ id }) => id)).toEqual(
			[...fictional.teams].sort((a, b) => a.rank - b.rank).map(({ id }) => id),
		);
		const forge = league?.teams[0];
		expect(forge).toMatchObject({
			id: "forge",
			name: packagedMatchContent.teams.find(({ id }) => id === "forge")?.name,
			...boardObjectives(fictional, "forge"),
		});
	});

	it("lists the real top leagues, not the internationals", () => {
		const view = teams(careerCore(), "real");
		expect(view.leagues.map(({ id }) => id)).toEqual([
			"LCK",
			"LPL",
			"LEC",
			"LCP",
			"LCS",
			"CBLOL",
		]);
		const lck = view.leagues[0]?.teams ?? [];
		expect(lck).toHaveLength(10);
		expect(lck[0]).toMatchObject({ id: "Gen.G", leagueRank: 1, short: "GEN" });
	});

	it("answers what career.create then sets", () => {
		const game = careerCore();
		const t1 = teams(game, "real").leagues[0]?.teams.find(
			({ id }) => id === "T1",
		);
		const set = game
			.send("career.create", { team: "T1", seed: 4 })
			.find(({ type }) => type === "career.objectivesSet");
		expect(set).toMatchObject({
			leagueRank: t1?.leagueRank,
			leagueSize: t1?.leagueSize,
			objectives: t1?.objectives,
		});
		// It still answers inside the career.
		expect(teams(game, "real").leagues[0]?.teams).toContainEqual(t1);
	});

	it("says the year the career starts in, the one of its overview", () => {
		expect(teams(careerCore(), "fictional").year).toBe(fictional.year);
		const game = careerCore();
		const { year } = teams(game, "real");
		expect(year).toBe(loadRealContent().season);
		game.send("career.create", { team: "T1", seed: 4 });
		expect(overview(game).year).toBe(year);
	});

	it("leaves out a league without teams", () => {
		const real = loadRealContent();
		const withoutCblol = (): SeasonContent => ({
			content: real.draft,
			version: real.version,
			season: real.season,
			match: {
				...real.match,
				teams: real.match.teams.filter(({ league }) => league !== "CBLOL"),
			},
		});
		const game = careerCore({ real: withoutCblol });
		expect(teams(game, "real").leagues.map(({ id }) => id)).not.toContain(
			"CBLOL",
		);
	});
});

describe("career.overview (I1)", () => {
	it("is null before the career", () => {
		expect(careerCore().query("career.overview", {})).toBeNull();
	});

	it("starts with the date, the first series and the objectives still open", () => {
		const game = careerCore();
		game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 2,
		});
		const view = overview(game);
		const season = game.query("season.overview", {}) as {
			year: number;
			today: number;
		};
		const [first] = competitionViews.schedule
			.parse(game.query("competition.schedule", { team: "forge" }))
			.sort((a, b) => a.day - b.day);
		expect(view).toMatchObject({
			team: "forge",
			preseason: true,
			// The set the career copied, which its screens name (plan 14, K2).
			content: "fictional",
			year: season.year,
			day: season.today,
			next: {
				series: first?.id,
				competition: "rift-league",
				stage: "regular",
				day: first?.day,
				bestOf: 1,
				opponent: first?.teams.find((team) => team !== "forge"),
			},
			recent: [],
		});
		expect(view.objectives).toEqual(
			boardObjectives(fictional, "forge").objectives.map((objective) => ({
				...objective,
				status: "pending",
			})),
		);
	});

	it("ends with no next series, the verdicts and the five latest series", () => {
		const game = careerCore();
		game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 2,
		});
		const facts = playToTheEnd(game, "forge");
		const view = overview(game);
		const verdict = facts.find(
			({ type }) => type === "career.objectiveResolved",
		);
		const profile = game.query("team.profile", { team: "forge" }) as {
			recent: unknown[];
		};
		expect(view.day).toBeNull();
		expect(view.preseason).toBe(false);
		expect(view.next).toBeNull();
		expect(view.recent).toEqual(profile.recent);
		expect(view.recent).toHaveLength(5);
		expect(view.objectives).toEqual([
			{
				...boardObjectives(fictional, "forge").objectives[0],
				status: verdict?.met ? "met" : "missed",
				placement: verdict?.placement,
				// The title is worth more, but its trust was already full (#2236).
				grade: "champion",
				moved: 0,
			},
		]);
	}, 60_000);

	it("gives the real first series of an LCK team", () => {
		const game = careerCore();
		game.send("career.create", { team: "T1", seed: 9 });
		expect(overview(game).next).toMatchObject({
			competition: "LCK",
			stage: "cup-groups",
		});
	});

	it("says the fearless mode of the next series, its competition's (#816)", () => {
		const real = careerCore();
		real.send("career.create", { team: "T1", seed: 9 });
		const lck = seasonBody("real", loadRealContent()).competitions.find(
			({ id }) => id === "LCK",
		);
		expect(lck?.fearless).toBeDefined();
		expect(overview(real).next?.fearless).toBe(lck?.fearless);
		const game = careerCore();
		game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 2,
		});
		const league = fictional.competitions.find(
			({ id }) => id === "rift-league",
		);
		expect(overview(game).next?.fearless).toBe(league?.fearless ?? "hard");
	});
});
