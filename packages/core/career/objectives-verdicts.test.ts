import type { BoardObjective, Competition } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import type { RunningSeason } from "../competition/handlers";
import { stageKey } from "../competition/stage-model";
import {
	boardObjectives,
	inheritedOnArrival,
	resolveObjectives,
} from "./objectives";

// Plan 14, O1, O3 and O4 at their boundaries (#942): who is asked for what,
// where a split leaves each team and when a qualification is lost. Built from
// hand-made season state, so every place and every tie is chosen.

type Target = Extract<BoardObjective, { kind: "placement" }>["target"];
type Row = readonly [team: string, rank: number];

/** A league "L" whose split runs `stages` in order; none has a name by default. */
const format = (stages: readonly string[], split?: string) =>
	({
		id: "L",
		stages: stages.map((id) => ({ id, ...(split && { name: { split } }) })),
	}) as unknown as Competition;

/** A season where each stage of "L" finished with its rows, or is still on. */
function seasonOf(
	stages: Record<string, readonly Row[] | "playing">,
	extra: Partial<Record<"formats", Competition[]>> = {},
) {
	return {
		formats: extra.formats ?? [format(Object.keys(stages))],
		stages: new Map(
			Object.entries(stages).map(([stage, rows]) => [
				stageKey({ competition: "L", stage }),
				rows === "playing"
					? { done: false }
					: {
							done: true,
							standings: { rows: rows.map(([team, rank]) => ({ team, rank })) },
						},
			]),
		),
	} as unknown as RunningSeason;
}

const placement = (target: Target): BoardObjective => ({
	id: "L",
	kind: "placement",
	competition: "L",
	target,
});

const verdictOf = (season: RunningSeason, team: string, target: Target) =>
	resolveObjectives(season, team, [placement(target)], []);

/** Six teams: two left after the regular stage, four in the playoffs. */
const split = seasonOf({
	regular: [
		["d", 1],
		["a", 2],
		["b", 3],
		["c", 4],
		["e", 5],
		["f", 6],
	],
	playoffs: [
		["a", 1],
		["b", 2],
		["c", 3],
		["d", 4],
	],
});

describe("where a split leaves each team (O3)", () => {
	it("ranks a later stage above any place in an earlier one", () => {
		const places = ["a", "b", "c", "d", "e", "f"].map(
			(team) => verdictOf(split, team, "notLast")[0],
		);
		expect(
			places.map(
				(verdict) => verdict && "placement" in verdict && verdict.placement,
			),
		).toEqual([1, 2, 3, 4, 5, 6]);
	});

	it.each<[Target, string, boolean]>([
		["final", "b", true],
		["final", "c", false],
		["top4", "d", true],
		["top4", "e", false],
		["top6", "f", true],
		["playoffs", "d", true],
		["playoffs", "e", false],
		["notLast", "e", true],
		["notLast", "f", false],
	])("judges %s for %s: met %s", (target, team, met) => {
		expect(verdictOf(split, team, target)).toEqual([
			{ objective: "L", met, placement: "abcdef".indexOf(team) + 1 },
		]);
	});

	it("gives tied teams the better place they share", () => {
		const tied = seasonOf({
			regular: [
				["a", 1],
				["b", 2],
				["c", 3],
				["d", 3],
				["e", 5],
			],
		});
		expect(verdictOf(tied, "c", "top4")).toEqual([
			{ objective: "L", met: true, placement: 3 },
		]);
		expect(verdictOf(tied, "d", "final")).toEqual([
			{ objective: "L", met: false, placement: 3 },
		]);
		expect(verdictOf(tied, "e", "top4")).toEqual([
			{ objective: "L", met: false, placement: 5 },
		]);
	});

	it("only counts the playoffs as reached in the split's last stage", () => {
		const playin = seasonOf({
			regular: [
				["a", 1],
				["b", 2],
				["c", 3],
			],
			playin: [
				["a", 1],
				["b", 2],
			],
			playoffs: [["a", 1]],
		});
		expect(verdictOf(playin, "a", "playoffs")).toEqual([
			{ objective: "L", met: true, placement: 1 },
		]);
		expect(verdictOf(playin, "b", "playoffs")).toEqual([
			{ objective: "L", met: false, placement: 2 },
		]);
	});

	it("never ranks a better place in an earlier stage above a later stage", () => {
		const season = seasonOf({
			playin: [
				["d", 1],
				["e", 2],
			],
			playoffs: [
				["a", 1],
				["b", 2],
				["c", 3],
				["d", 4],
			],
		});
		expect(verdictOf(season, "d", "top4")).toEqual([
			{ objective: "L", met: true, placement: 4 },
		]);
	});

	it("waits until every stage of the split is done", () => {
		const playing = seasonOf({ regular: [["a", 1]], playoffs: "playing" });
		expect(verdictOf(playing, "a", "notLast")).toEqual([]);
	});

	it("gives no verdict to a team that did not play the split", () => {
		expect(verdictOf(split, "z", "notLast")).toEqual([]);
		const unknown = seasonOf({ regular: [["a", 1]] }, { formats: [] });
		expect(verdictOf(unknown, "a", "notLast")).toEqual([]);
	});

	it("reads only the stages of the objective's split", () => {
		const season = seasonOf(
			{
				regular: [
					["a", 1],
					["b", 2],
				],
				summer: "playing",
			},
			{
				formats: [
					{
						id: "L",
						stages: [
							{ id: "regular", name: { split: "spring" } },
							{ id: "summer", name: { split: "summer" } },
						],
					} as unknown as Competition,
				],
			},
		);
		const spring = { ...placement("final"), id: "L/spring", split: "spring" };
		expect(
			resolveObjectives(season, "b", [spring as BoardObjective], []),
		).toEqual([{ objective: "L/spring", met: true, placement: 2 }]);
	});
});

/**
 * A season of league "L" (stages `l1`, `l2`) and league "M" (stage `m1`), with
 * `places` places at MSI and Worlds for each league and the given facts.
 */
function qualifying(
	facts: readonly { team: string; to: string; from: string }[],
	done: readonly string[] = [],
	places: Record<string, number> = { msi: 1, worlds: 1 },
) {
	const nodes = [
		["L", "l1"],
		["L", "l2"],
		["M", "m1"],
	].map(([competition = "", stage = ""]) => ({ competition, stage }));
	const incoming = Object.entries(places).map(
		([event, count]) =>
			[
				event,
				["L", "M"].flatMap((league) =>
					Array.from({ length: count }, (_, place) => ({ league, place })),
				),
			] as const,
	);
	return {
		graph: {
			nodes: new Map(nodes.map((ref) => [stageKey(ref), { ref }])),
			teams: new Map(
				["a", "b", "m"].map((id) => [
					id,
					{ id, competition: id === "m" ? "M" : "L" },
				]),
			),
			incoming: new Map(incoming),
		},
		stages: new Map(
			nodes.map((ref) => [stageKey(ref), { done: done.includes(ref.stage) }]),
		),
		qualifications: new Map(facts.map((fact, index) => [String(index), fact])),
	} as unknown as RunningSeason;
}

const qualify = (to: string[]): BoardObjective[] => [
	{ id: "qualify", kind: "qualify", to },
];

describe("when a qualification is known (O4)", () => {
	it("is met by the first event of the objective the team reached", () => {
		const season = qualifying([
			{ team: "a", to: "worlds", from: "L" },
			{ team: "a", to: "msi", from: "L" },
		]);
		expect(
			resolveObjectives(season, "a", qualify(["msi", "worlds"]), []),
		).toEqual([{ objective: "qualify", met: true, qualified: "msi" }]);
	});

	it("waits while its league still has places to give", () => {
		const season = qualifying([
			{ team: "b", to: "msi", from: "L" },
			{ team: "m", to: "worlds", from: "M" },
		]);
		// MSI is filled by another team of the league, but Worlds is still open.
		expect(
			resolveObjectives(season, "a", qualify(["msi", "worlds"]), []),
		).toEqual([]);
		expect(resolveObjectives(season, "a", qualify(["msi"]), [])).toEqual([
			{ objective: "qualify", met: false, qualified: null },
		]);
	});

	it("counts only the places of the team's own league as filled", () => {
		// Two places at Worlds: one filled is not enough.
		const two = qualifying([{ team: "b", to: "worlds", from: "L" }], [], {
			worlds: 2,
		});
		expect(resolveObjectives(two, "a", qualify(["worlds"]), [])).toEqual([]);
		// The other league's team fills its own place, not this league's.
		const other = qualifying([{ team: "m", to: "worlds", from: "M" }]);
		expect(resolveObjectives(other, "a", qualify(["worlds"]), [])).toEqual([]);
	});

	it("is lost when every stage of its league is over", () => {
		expect(
			resolveObjectives(qualifying([], ["l1"]), "a", qualify(["worlds"]), []),
		).toEqual([]);
		// The other league still playing does not matter.
		expect(
			resolveObjectives(
				qualifying([], ["l1", "l2"]),
				"a",
				qualify(["worlds"]),
				[],
			),
		).toEqual([{ objective: "qualify", met: false, qualified: null }]);
	});
});

/** A league of `size` teams whose single split takes `playoffs` to its last stage. */
function league(
	size: number,
	playoffs: number,
	ranks?: readonly number[],
	places: Record<string, number> = { msi: 1, worlds: 2 },
) {
	const teams = Array.from({ length: size }, (_, index) => ({
		id: `t${String(index + 1).padStart(2, "0")}`,
		competition: "L",
		rank: ranks?.[index] ?? index + 1,
	}));
	const competition = {
		id: "L",
		stages: [
			{ id: "regular", play: { size } },
			{ id: "playoffs", play: { size: playoffs } },
		],
		slots: Object.entries(places).map(([to, count]) => ({ to, count })),
	} as unknown as Competition;
	return { competitions: [competition], teams };
}

const targetOf = (body: ReturnType<typeof league>, team: string) =>
	boardObjectives(body, team).objectives.map((objective) =>
		objective.kind === "placement"
			? objective.target
			: objective.to.join(" or "),
	);

describe("who is asked for what at each boundary (O1)", () => {
	it.each([
		["t01", ["final", "worlds"]],
		["t02", ["top4", "msi or worlds"]],
		["t03", ["top4"]],
		["t04", ["top6"]],
		["t05", ["playoffs"]],
		["t06", ["playoffs"]],
		["t07", ["notLast"]],
		["t08", ["notLast"]],
	])(
		"in a league of 8 with 6 in the playoffs, asks %s for %j",
		(team, expected) => {
			expect(targetOf(league(8, 6), team)).toEqual(expected);
		},
	);

	it.each([
		// Fewer than six fit the playoffs: they are what is asked for.
		[8, 4, "t04", ["playoffs"]],
		[8, 3, "t04", ["notLast"]],
		// The first quarter of 14 are four clubs, and of 16 no more than four.
		[14, 8, "t04", ["top4"]],
		[16, 8, "t04", ["top4"]],
		[16, 8, "t05", ["top6"]],
		// Where everyone would meet them, a top 4, a top 6 or the playoffs are not asked.
		[4, 4, "t02", ["notLast", "msi or worlds"]],
		[6, 6, "t03", ["top4"]],
		[6, 6, "t04", ["notLast"]],
	] as const)(
		"in a league of %i with %i in the playoffs, asks %s for %j",
		(size, playoffs, team, expected) => {
			expect(targetOf(league(size, playoffs), team)).toEqual(expected);
		},
	);

	it.each([
		// Three places at Worlds: the last club within them can go to either.
		[{ msi: 2, worlds: 3 }, ["worlds", "worlds", "msi or worlds", null]],
		// A league with no place at the MSI, or none at Worlds.
		[{ worlds: 2 }, ["worlds", "worlds", null, null]],
		[{ msi: 2 }, ["msi", "msi", null, null]],
		[{}, [null, null, null, null]],
	])("asks for the internationals its places reach: %j", (places, expected) => {
		const body = league(10, 6, undefined, places);
		const events = ["t01", "t02", "t03", "t04"].map(
			(team) =>
				boardObjectives(body, team)
					.objectives.flatMap((asked) =>
						asked.kind === "qualify" ? [asked.to.join(" or ")] : [],
					)
					.at(0) ?? null,
		);
		expect(events).toEqual(expected);
	});

	it("breaks a tie in seed by the team's id", () => {
		const body = league(4, 2, [5, 5, 1, 9]);
		expect(boardObjectives(body, "t01").leagueRank).toBe(2);
		expect(boardObjectives(body, "t02").leagueRank).toBe(3);
		expect(boardObjectives(body, "t03").leagueRank).toBe(1);
		expect(boardObjectives(body, "t04")).toMatchObject({
			leagueRank: 4,
			leagueSize: 4,
		});
		// Listed out of order, three teams on one seed still sort by id.
		const three = league(3, 2, [7, 7, 7]);
		const reversed = { ...three, teams: [...three.teams].reverse() };
		expect(
			["t01", "t02", "t03"].map(
				(team) => boardObjectives(reversed, team).leagueRank,
			),
		).toEqual([1, 2, 3]);
	});

	it("ranks a team only among the teams of its own league", () => {
		const body = league(4, 2);
		const withOther = {
			...body,
			teams: [{ id: "a0", competition: "M", rank: 0 }, ...body.teams],
		};
		expect(boardObjectives(withOther, "t01")).toMatchObject({
			leagueRank: 1,
			leagueSize: 4,
		});
	});

	it("rejects a team without a team entry or without a league", () => {
		const body = league(2, 2);
		expect(() => boardObjectives(body, "nobody")).toThrow(
			"nobody plays in no league",
		);
		const lost = {
			...body,
			teams: [...body.teams, { id: "lost", competition: "M", rank: 1 }],
		};
		expect(() => boardObjectives(lost, "lost")).toThrow(
			"lost plays in no league",
		);
	});
});

describe("what a new club's board inherits (C7, decision of 16-12)", () => {
	type Progress = number | "done";
	/** Team "a" plays league "L"; each stage has played so many series, or is done. */
	function seasonWith(
		leagues: Record<string, Competition["stages"]>,
		progress: Record<string, Progress>,
	) {
		return {
			formats: Object.entries(leagues).map(([id, stages]) => ({ id, stages })),
			graph: { teams: new Map([["a", { id: "a", competition: "L" }]]) },
			stages: new Map(
				Object.entries(leagues).flatMap(([competition, stages]) =>
					stages.map(({ id }) => {
						const at = progress[`${competition}/${id}`] ?? 0;
						return [
							stageKey({ competition, stage: id }),
							{
								done: at === "done",
								played: Array.from(
									{ length: at === "done" ? 0 : at },
									() => ({}),
								),
							},
						] as const;
					}),
				),
			),
		} as unknown as RunningSeason;
	}
	const stage = (id: string, split?: string) =>
		({
			id,
			...(split && { name: { split } }),
		}) as Competition["stages"][number];
	const oneSplit = { L: [stage("regular"), stage("playoffs")] };
	const worlds: BoardObjective = {
		id: "qualify",
		kind: "qualify",
		to: ["worlds"],
	};
	const inherits = (season: RunningSeason, objective: BoardObjective) =>
		inheritedOnArrival(season, "a", objective);

	it("inherits the split and the season once a series is played", () => {
		const season = seasonWith(oneSplit, { "L/regular": 1 });
		expect(inherits(season, placement("final"))).toBe(true);
		expect(inherits(season, worlds)).toBe(true);
	});

	it("inherits nothing before the first series", () => {
		const season = seasonWith(oneSplit, {});
		expect(inherits(season, placement("final"))).toBe(false);
		expect(inherits(season, worlds)).toBe(false);
	});

	it("inherits nothing while only another league has started", () => {
		const season = seasonWith(
			{ ...oneSplit, M: [stage("regular")] },
			{ "M/regular": 3 },
		);
		expect(inherits(season, placement("final"))).toBe(false);
		expect(inherits(season, worlds)).toBe(false);
	});

	it("between two splits, inherits the season but not the next split", () => {
		const season = seasonWith(
			{
				L: [
					stage("spring-regular", "spring"),
					stage("spring-playoffs", "spring"),
					stage("summer-regular", "summer"),
				],
			},
			{ "L/spring-regular": "done", "L/spring-playoffs": "done" },
		);
		const summer: BoardObjective = {
			id: "L/summer",
			kind: "placement",
			competition: "L",
			split: "summer",
			target: "final",
		};
		expect(inherits(season, summer)).toBe(false);
		expect(inherits(season, worlds)).toBe(true);
	});

	it("counts a stage done with no series of its own as started", () => {
		const season = seasonWith(oneSplit, { "L/regular": "done" });
		expect(inherits(season, placement("final"))).toBe(true);
	});
});
