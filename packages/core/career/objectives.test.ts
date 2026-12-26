import type { Competition } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { seasonBody } from "../competition/exhibition";
import { loadRealContent, packagedMatchContent } from "../content";
import { boardObjectives } from "./objectives";

// Plan 14, O1 and O2: the board sets one objective per split of the team's
// league and one to qualify for an international, from the team's rank in its
// league. No dice: the same content and team always give the same objectives.

const real = seasonBody("real", loadRealContent());
const fictional = seasonBody("fictional", { match: packagedMatchContent });

const targets = (team: string, body = real) =>
	boardObjectives(body, team).objectives.map((objective) =>
		objective.kind === "placement"
			? `${objective.id}: ${objective.target}`
			: `${objective.id}: ${objective.to.join(" or ")}`,
	);

describe("objectives by rank in the league (O1)", () => {
	it("asks a top-quarter team for every final and for Worlds", () => {
		expect(targets("Gen.G")).toEqual([
			"LCK/winter: final",
			"LCK/spring: final",
			"LCK/summer: final",
			"qualify: worlds",
		]);
		expect(boardObjectives(real, "Gen.G")).toMatchObject({
			leagueRank: 1,
			leagueSize: 10,
		});
	});

	it("asks the second quarter for a top 4 and for MSI or Worlds", () => {
		expect(targets("Dplus Kia")).toEqual([
			"LCK/winter: top4",
			"LCK/spring: top4",
			"LCK/summer: top4",
			"qualify: msi or worlds",
		]);
	});

	it("asks the bottom half for the playoffs while its rank fits them", () => {
		// Sixth of ten, and every LCK split takes six teams to its playoffs.
		expect(targets("BNK FEARX")).toEqual([
			"LCK/winter: playoffs",
			"LCK/spring: playoffs",
			"LCK/summer: playoffs",
		]);
		// Eighth of fourteen: the LPL playoffs take eight.
		expect(boardObjectives(real, "Invictus Gaming").leagueRank).toBe(8);
		expect(targets("Invictus Gaming")).toEqual([
			"LPL/winter: playoffs",
			"LPL/spring: playoffs",
			"LPL/summer: playoffs",
		]);
	});

	it("asks the last team of its league only not to finish last", () => {
		expect(boardObjectives(real, "DN SOOPers")).toMatchObject({
			leagueRank: 10,
			leagueSize: 10,
		});
		expect(targets("DN SOOPers")).toEqual([
			"LCK/winter: notLast",
			"LCK/spring: notLast",
			"LCK/summer: notLast",
		]);
	});

	it("names each split's competition and split", () => {
		expect(boardObjectives(real, "G2 Esports").objectives[0]).toEqual({
			id: "LEC/winter",
			kind: "placement",
			competition: "LEC",
			split: "winter",
			target: "final",
		});
	});

	it("sets no qualification in a league without international places", () => {
		// The fictional league has no splits and sends no one anywhere.
		expect(targets("forge", fictional)).toEqual(["rift-league: final"]);
		expect(boardObjectives(fictional, "forge").objectives[0]).toEqual({
			id: "rift-league",
			kind: "placement",
			competition: "rift-league",
			target: "final",
		});
		expect(targets("flintwake", fictional)).toEqual(["rift-league: notLast"]);
	});

	it("only asks for the internationals the league can reach", () => {
		const competitions = real.competitions.map((competition) =>
			competition.id === "CBLOL"
				? {
						...competition,
						slots: competition.slots?.filter(({ to }) => to !== "worlds"),
					}
				: competition,
		);
		const body = { ...real, competitions };
		expect(targets("FURIA", body)).not.toContain("qualify: worlds");
		expect(targets("LOUD", body)).toContain("qualify: msi");
	});

	it("rejects a team that is not in the content", () => {
		expect(() => boardObjectives(real, "nobody")).toThrow();
	});
});

/** A league of `size` teams with a regular stage and playoffs of `playoffs`. */
const league = (size: number, playoffs: number, splits: number) => {
	const teams = Array.from({ length: size }, (_, index) => ({
		id: `t${index}`,
		competition: "L",
		region: "L",
		rank: index * 3 + 1,
	}));
	const split = ["winter", "spring", "summer"] as const;
	const competition = {
		id: "L",
		kind: "league",
		verified: false,
		tiebreakerBestOf: 3,
		tiebreak: ["seriesWins"],
		slots: [{ to: "worlds", rule: "standing", stage: "s0-po", count: 1 }],
		stages: Array.from({ length: splits }, (_, index) => [
			{
				id: `s${index}`,
				name: { split: split[index], stage: "regular" },
				window: {
					startWeek: index * 4,
					weeks: 2,
					matchDays: 2,
					maxSeriesPerDay: 4,
				},
				entrants: { kind: "fixed", teams: teams.map(({ id }) => id) },
				play: { type: "roundRobin", size, rounds: 1, bestOf: 1 },
			},
			{
				id: `s${index}-po`,
				name: { split: split[index], stage: "playoffs" },
				window: {
					startWeek: index * 4 + 2,
					weeks: 1,
					matchDays: 2,
					maxSeriesPerDay: 4,
				},
				entrants: {
					kind: "standing",
					stage: `s${index}`,
					from: 1,
					to: playoffs,
				},
				play: { type: "singleElim", size: playoffs, bestOf: [3] },
			},
		]).flat(),
	} as unknown as Competition;
	return { competitions: [competition], teams };
};

const STRICTNESS = ["final", "top4", "playoffs", "notLast"];

describe("objectives without dice (O2)", () => {
	it("are the same with any seed of a career", async () => {
		await fc.assert(
			fc.property(
				fc.nat(),
				fc.constantFrom("forge", "nightjar"),
				(seed, team) => {
					const body = { ...fictional, seed };
					expect(boardObjectives(body, team)).toEqual(
						boardObjectives(fictional, team),
					);
				},
			),
		);
	});

	it("give one objective per split, never easier for a better rank", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 2, max: 16 }),
				fc.integer({ min: 1, max: 3 }),
				fc.nat(),
				(size, splits, cut) => {
					const playoffs = 2 + (cut % (size - 1));
					const body = league(size, playoffs, splits);
					const strictness = body.teams.map(({ id }) => {
						const { objectives, leagueRank } = boardObjectives(body, id);
						const placement = objectives.flatMap((objective) =>
							objective.kind === "placement" ? [objective.target] : [],
						);
						expect(placement).toHaveLength(splits);
						expect(new Set(placement).size).toBe(1);
						// The bottom half never qualifies; nobody is asked for playoffs
						// a rank below the cut.
						if (leagueRank * 2 > size + 1)
							expect(objectives.every(({ kind }) => kind === "placement")).toBe(
								true,
							);
						if (placement[0] === "playoffs")
							expect(leagueRank).toBeLessThanOrEqual(playoffs);
						return STRICTNESS.indexOf(placement[0] as string);
					});
					expect(strictness).toEqual([...strictness].sort((a, b) => a - b));
					expect(strictness[0]).toBe(0);
				},
			),
		);
	});
});
