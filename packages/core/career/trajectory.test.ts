import { describe, expect, it } from "vitest";
import type { Fact } from "../server/dispatcher";
import { careerCore, playToTheEnd } from "./career.fixtures";
import { projectFacts } from "./projections";
import { trajectory } from "./trajectory";

// Plan 14 §6.2, Y1 to Y3 (#1103): the manager's trajectory is a projection of
// the career's facts: the club of each stretch of each season, its dates, the
// results, the objectives, the titles and the sackings.

let position = 0;
const fact = (type: string, body: object = {}): Fact => ({
	type,
	position: position++,
	...body,
});

const created = (team: string) => fact("career.created", { team });
const season = (year: number) =>
	fact("season.created", {
		year,
		humanTeam: "forge",
		competitions: [
			{ id: "lck", stages: [{ id: "split" }, { id: "playoffs" }] },
		],
	});
const played = (day: number) =>
	fact("competition.seriesRecorded", {
		day,
		teams: ["a", "b"],
		score: [2, 0],
	});
const finished = (stage: string, teams: string[]) =>
	fact("competition.stageFinished", {
		competition: "lck",
		stage,
		standings: teams.map((team, index) => ({ team, rank: index + 1 })),
	});
const resolved = (objective: string, met: boolean) =>
	fact("career.objectiveResolved", { objective, met, placement: 1 });
const accepted = (from: string, to: string) =>
	fact("career.offerAccepted", { offerId: "o1", from, to });

/** The trajectory of a career whose facts are `facts`. */
const of = (...facts: Fact[]) => {
	const { rows } = projectFacts(null, facts);
	return trajectory(rows);
};

describe("career.trajectory (Y1)", () => {
	it("gives one stretch for a career that never changes club", () => {
		const { stints } = of(
			created("forge"),
			season(2026),
			played(3),
			resolved("split-1", true),
			resolved("qualify", false),
			finished("split", ["forge", "ember"]),
			finished("playoffs", ["forge", "ember"]),
		);
		expect(stints).toEqual([
			{
				year: 2026,
				team: "forge",
				from: null,
				to: null,
				results: [
					{ competition: "lck", stage: "split", rank: 1 },
					{ competition: "lck", stage: "playoffs", rank: 1 },
				],
				objectives: { met: 1, missed: 1 },
				trophies: ["lck"],
				sacked: null,
			},
		]);
	});

	it("keeps a stretch per season, in order", () => {
		const { stints } = of(
			created("forge"),
			season(2026),
			finished("playoffs", ["ember", "forge"]),
			season(2027),
			finished("split", ["forge", "ember"]),
		);
		expect(stints.map(({ year, team }) => [year, team])).toEqual([
			[2026, "forge"],
			[2027, "forge"],
		]);
		expect(stints[0]?.trophies).toEqual([]);
		expect(stints[1]?.results).toEqual([
			{ competition: "lck", stage: "split", rank: 1 },
		]);
	});

	it("records a sacking in the stretch where it happened", () => {
		const { stints } = of(
			created("forge"),
			season(2026),
			resolved("split-1", false),
			fact("career.sacked", { season: 2026, reason: "trust" }),
		);
		expect(stints[0]?.sacked).toEqual({ reason: "trust" });
		expect(stints[0]?.objectives).toEqual({ met: 0, missed: 1 });
	});

	it("ends the stretch the day of the sacking, whatever comes next", () => {
		const sacked = [
			created("forge"),
			season(2026),
			played(10),
			fact("career.sacked", { season: 2026, reason: "trust" }),
		];
		expect(of(...sacked).stints).toMatchObject([{ from: null, to: 10 }]);
		const later = [...sacked, played(40), accepted("forge", "ember")];
		expect(of(...later).stints).toMatchObject([
			{ team: "forge", from: null, to: 10 },
			{ team: "ember", from: 40, to: null },
		]);
	});

	it("counts nothing the club does once it has sacked the manager", () => {
		const { stints } = of(
			created("forge"),
			season(2026),
			finished("split", ["forge", "ember"]),
			fact("career.sacked", { season: 2026, reason: "trust" }),
			finished("playoffs", ["forge", "ember"]),
		);
		expect(stints[0]).toMatchObject({
			results: [{ stage: "split", rank: 1 }],
			trophies: [],
		});
	});

	it("is empty for a quick draft with no career", () => {
		expect(of(season(2026), played(1)).stints).toEqual([]);
	});
});

describe("changing club mid-season (Y2)", () => {
	it("splits the season in two stretches, each with its dates and results", () => {
		const { stints } = of(
			created("forge"),
			season(2026),
			played(10),
			finished("split", ["forge", "ember"]),
			accepted("forge", "ember"),
			played(12),
			resolved("playoffs", true),
			finished("playoffs", ["ember", "forge"]),
		);
		expect(stints).toHaveLength(2);
		expect(stints[0]).toMatchObject({
			team: "forge",
			from: null,
			to: 10,
			results: [{ stage: "split", rank: 1 }],
			objectives: { met: 0, missed: 0 },
			trophies: [],
		});
		expect(stints[1]).toMatchObject({
			team: "ember",
			from: 10,
			to: null,
			results: [{ stage: "playoffs", rank: 1 }],
			objectives: { met: 1, missed: 0 },
			trophies: ["lck"],
		});
	});

	it("leaves out a title the old club wins once the user has gone", () => {
		const { stints } = of(
			created("forge"),
			season(2026),
			played(10),
			accepted("forge", "ember"),
			finished("playoffs", ["forge", "ember"]),
		);
		expect(stints.map(({ trophies }) => trophies)).toEqual([[], []]);
	});

	it("gives each title to the stretch it was won in, back at the same club too", () => {
		const title = (competition: string) =>
			fact("competition.stageFinished", {
				competition,
				stage: "final",
				standings: [{ team: "forge", rank: 1 }],
			});
		const { stints } = of(
			created("forge"),
			fact("season.created", {
				year: 2026,
				humanTeam: "forge",
				competitions: ["first", "away", "back"].map((id) => ({
					id,
					stages: [{ id: "final" }],
				})),
			}),
			title("first"),
			accepted("forge", "ember"),
			title("away"),
			accepted("ember", "forge"),
			title("back"),
		);
		expect(stints.map(({ team, trophies }) => [team, trophies])).toEqual([
			["forge", ["first"]],
			["ember", []],
			["forge", ["back"]],
		]);
	});

	it("keeps both stretches when the change is on the first day", () => {
		const { stints } = of(
			created("forge"),
			season(2026),
			accepted("forge", "ember"),
		);
		expect(stints.map(({ team, from, to }) => [team, from, to])).toEqual([
			["forge", null, 0],
			["ember", null, null],
		]);
	});

	it("starts the next season with the new club", () => {
		const { stints } = of(
			created("forge"),
			season(2026),
			accepted("forge", "ember"),
			season(2027),
		);
		expect(stints.at(-1)).toMatchObject({
			year: 2027,
			team: "ember",
			from: null,
		});
	});
});

describe("an ended career (Y3)", () => {
	it("keeps its trajectory after the sacking and the end", () => {
		const { stints } = of(
			created("forge"),
			season(2026),
			fact("career.sacked", { season: 2026, reason: "trust" }),
			fact("career.waitingStarted", { until: "2027" }),
			fact("career.ended", { reason: "unemployed" }),
		);
		expect(stints).toHaveLength(1);
		expect(stints[0]?.sacked).toEqual({ reason: "trust" });
	});
});

describe("on a played career", () => {
	it("folds the same in one go and in two", () => {
		const core = careerCore();
		const facts = [
			...core.send("career.create", {
				team: "forge",
				content: "fictional",
				seed: 7,
			}),
			...playToTheEnd(core, "forge"),
		] as Fact[];
		const whole = projectFacts(null, facts);
		const half = facts.length >> 1;
		const first = projectFacts(null, facts.slice(0, half));
		const second = projectFacts(first.context, facts.slice(half));
		expect([...first.rows.trajectory, ...second.rows.trajectory]).toEqual(
			whole.rows.trajectory,
		);
		const { stints } = trajectory(whole.rows);
		expect(stints).toHaveLength(1);
		expect(stints[0]?.team).toBe("forge");
		expect(stints[0]?.results.length).toBeGreaterThan(0);
		const { met, missed } = stints[0]?.objectives ?? { met: 0, missed: 0 };
		expect(met + missed).toBeGreaterThan(0);
	}, 60_000);
});

describe("career.trajectory rows", () => {
	const arrived = (position: number, year: number, team: string, day = 0) => ({
		kind: "arrived" as const,
		position,
		year,
		team,
		day,
	});
	const title = (team: string, position: number) => ({
		year: 2026,
		competition: `cup-${position}`,
		team,
		position,
		mvp: null,
	});

	it("a new season leaves the last stretch of the one before open", () => {
		const { stints } = trajectory({
			trajectory: [arrived(0, 2026, "forge"), arrived(5, 2027, "ember")],
			honours: [],
		});
		expect(stints.map(({ to }) => to)).toEqual([null, null]);
	});

	it("a title won after the sacking and before the next club is nobody's", () => {
		const { stints } = trajectory({
			trajectory: [
				arrived(0, 2026, "forge"),
				{
					kind: "sacked",
					position: 4,
					year: 2026,
					team: "forge",
					day: 9,
					reason: "trust",
				},
				arrived(8, 2026, "ember", 12),
			],
			honours: [title("forge", 2), title("forge", 6), title("ember", 9)],
		});
		expect(stints.map(({ to, trophies }) => [to, trophies])).toEqual([
			[9, ["cup-2"]],
			[null, ["cup-9"]],
		]);
	});
});
