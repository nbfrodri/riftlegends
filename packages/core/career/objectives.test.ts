import type { Competition } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { seasonBody } from "../competition/exhibition";
import { loadRealContent, packagedMatchContent } from "../content";
import { ambitionOf, BY_QUARTER } from "./objective-rules";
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
	it("asks the first of its league for every final and for Worlds", () => {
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

	/** The clubs of a league by place, with what each split asks and the event. */
	const table = (league: string) =>
		real.teams
			.filter(({ competition }) => competition === league)
			.map(({ id }) => boardObjectives(real, id))
			.sort((a, b) => a.leagueRank - b.leagueRank)
			.map(({ objectives }) => {
				const splits = objectives.flatMap((asked) =>
					asked.kind === "placement" ? [asked.target] : [],
				);
				const event = objectives.flatMap((asked) =>
					asked.kind === "qualify" ? [asked.to.join(" or ")] : [],
				);
				return [...new Set(splits), ...event].join(", ");
			});

	// The table approved on 30-12 (#2236), with the places of each real league.
	it.each([
		[
			"LCK",
			[
				"final, worlds",
				"top4, worlds",
				"top4, msi or worlds",
				"top6",
				"top6",
				"playoffs",
				...Array(4).fill("notLast"),
			],
		],
		[
			"LPL",
			[
				"final, worlds",
				"top4, worlds",
				"top4, msi or worlds",
				"top4",
				...Array(3).fill("top6"),
				"playoffs",
				...Array(6).fill("notLast"),
			],
		],
		[
			"LEC",
			[
				"final, worlds",
				"top4, worlds",
				"top4, msi or worlds",
				"top6",
				"top6",
				"playoffs",
				"playoffs, notLast",
				"playoffs, notLast",
				"notLast",
				"notLast",
			],
		],
		[
			"LCP",
			[
				"final, worlds",
				"top4, worlds",
				"top4, msi or worlds",
				"top6, playoffs",
				"playoffs, notLast",
				"playoffs, notLast",
				"notLast",
				"notLast",
			],
		],
		[
			"LCS",
			[
				"final, worlds",
				"top4, worlds",
				"top4, msi or worlds",
				"top6",
				"playoffs",
				"playoffs",
				"notLast",
				"notLast",
			],
		],
		[
			"CBLOL",
			[
				"final, worlds",
				"top4, msi or worlds",
				"top4",
				"top6",
				"playoffs",
				"playoffs",
				"notLast",
				"notLast",
			],
		],
	])("asks each club of the %s by its place", (league, expected) => {
		expect(table(league)).toEqual(expected);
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

	it("keeps the rule by quarters for a season that started with it (#2236)", () => {
		const before = (team: string) =>
			boardObjectives(real, team, BY_QUARTER).objectives.map((asked) =>
				asked.kind === "placement" ? asked.target : asked.to.join(" or "),
			);
		const all = (target: string) => [target, target, target];
		expect(before("Gen.G")).toEqual([...all("final"), "worlds"]);
		expect(before("Dplus Kia")).toEqual([...all("top4"), "msi or worlds"]);
		expect(before("BNK FEARX")).toEqual(all("playoffs"));
		expect(before("DN SOOPers")).toEqual(all("notLast"));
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
		// With one place left, at the MSI, only the first is asked for it.
		expect(targets("LOUD", body).some((asked) => asked.includes("msi"))).toBe(
			false,
		);
		expect(
			body.teams
				.filter(({ competition }) => competition === "CBLOL")
				.flatMap(({ id }) => targets(id, body))
				.filter((asked) => asked.startsWith("qualify")),
		).toEqual(["qualify: msi"]);
	});

	it("rejects a team that is not in the content", () => {
		expect(() => boardObjectives(real, "nobody")).toThrow();
	});
});

describe("what a club plays for (#2236)", () => {
	const ambition = (team: string) => {
		const { objectives, leagueRank, leagueSize } = boardObjectives(real, team);
		const own = real.teams.find(({ id }) => id === team)?.competition;
		const league = real.competitions.find(({ id }) => id === own);
		if (!league) throw new Error("no league");
		return ambitionOf(
			{ league, place: leagueRank, size: leagueSize },
			objectives,
		);
	};

	it("is still the title in the first quarter, and an international in the upper half", () => {
		const both = { titleContender: true, internationalContender: true };
		expect(ambition("Gen.G")).toEqual(both);
		const lck = real.teams
			.filter(({ competition }) => competition === "LCK")
			.sort((a, b) => a.rank - b.rank)
			.map(({ id }) => ambition(id));
		expect(lck.map(({ titleContender }) => titleContender)).toEqual(
			lck.map((_, n) => n < 3),
		);
		expect(lck.map((own) => own.internationalContender)).toEqual(
			lck.map((_, n) => n < 5),
		);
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

const STRICTNESS = ["final", "top4", "top6", "playoffs", "notLast"];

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
