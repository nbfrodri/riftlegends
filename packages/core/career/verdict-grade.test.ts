import type { BoardObjective, Competition } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { seasonBody } from "../competition/exhibition";
import { stageKey } from "../competition/stage-model";
import { loadRealContent } from "../content";
import { min } from "../math/int";
import {
	type BoardStage,
	type PlayedSplits,
	resolveObjectives,
} from "./objectives";
import { boardTrust, type Judged } from "./sacking";
import { judged } from "./verdict-grade";

// #2236: how near each verdict was, worked out of the place it keeps, and that
// a better place never leaves less trust.

type Placement = Extract<BoardObjective, { kind: "placement" }>;
type Target = Placement["target"];

const TARGETS: readonly Target[] = [
	"final",
	"top4",
	"top6",
	"playoffs",
	"notLast",
];

/** A league whose split ends in playoffs of `size` places. */
const league = (size: number, type = "doubleElim") =>
	({
		id: "L",
		stages: [
			{
				...{ id: "regular", play: { type: "roundRobin", size: 16 } },
				entrants: { kind: "fixed", teams: [] },
			},
			{
				...{ id: "playoffs", play: { type, size } },
				entrants: { kind: "standing", stage: "regular", from: 1, to: size },
			},
		],
	}) as unknown as Competition;

const playedBy = (teams: number) =>
	({
		done: true,
		standings: {
			rows: Array.from({ length: teams }, (_, n) => ({
				...{ team: `${n}`, rank: n + 1 },
			})),
		},
	}) as unknown as BoardStage;

/** The season of `format`, whose split `teams` clubs played. */
const season = (format: Competition, teams = 14): PlayedSplits => ({
	formats: [format],
	stages: new Map(
		format.stages.map(({ id, play }, n) => [
			stageKey({ competition: format.id, stage: id }),
			playedBy(n ? play.size : teams),
		]),
	),
});

const asked = (target: Target): Placement => ({
	id: "L",
	kind: "placement",
	competition: "L",
	target,
});

/** Whether finishing at `place` of `teams` meets `target`. */
const meets = (target: Target, place: number, size: number, teams: number) =>
	place <=
	{ final: 2, top4: 4, top6: 6, playoffs: size, notLast: teams - 1 }[target];

const gradeOf = (
	target: Target,
	place: number,
	format = league(8),
	teams = 14,
) =>
	judged(
		season(format, teams),
		[asked(target)],
		[
			{
				objective: "L",
				met: meets(target, place, format.stages.at(-1)?.play.size ?? 0, teams),
				placement: place,
			},
		],
	)[0]?.grade;

describe("how near a verdict was", () => {
	it.each<[Target, number, Judged["grade"]]>([
		["notLast", 1, "champion"],
		["final", 1, "champion"],
		["final", 2, undefined],
		["final", 3, "onePlace"],
		["final", 4, undefined],
		["top4", 5, "onePlace"],
		["top4", 6, "oneRound"],
		["top4", 7, undefined],
		["top6", 7, "onePlace"],
		["top6", 8, "oneRound"],
		["top6", 9, undefined],
		["playoffs", 9, "onePlace"],
		["playoffs", 10, undefined],
		// The last of its split is not near anything: it always missed by far.
		["notLast", 14, undefined],
	])("judges %s in place %i: %s", (target, place, grade) => {
		expect(gradeOf(target, place)).toBe(grade);
	});

	it("counts a round only inside the playoffs", () => {
		// With six in the playoffs, eighth did not play the round before the sixth.
		expect(gradeOf("top6", 7, league(6))).toBe("onePlace");
		expect(gradeOf("top6", 8, league(6))).toBeUndefined();
		// In a single bracket the two losing semi-finalists fall together.
		expect(gradeOf("final", 4, league(8, "singleElim"))).toBe("oneRound");
		// A table has places, not rounds.
		expect(gradeOf("top4", 6, league(8, "roundRobin"))).toBeUndefined();
	});

	it("never finds the last of its split near, however close the target is", () => {
		const four = league(4, "singleElim");
		expect(gradeOf("final", 3, four, 4)).toBe("onePlace");
		expect(gradeOf("final", 4, four, 4)).toBeUndefined();
		expect(gradeOf("playoffs", 8, league(7), 9)).toBe("onePlace");
		expect(gradeOf("playoffs", 8, league(7), 8)).toBeUndefined();
	});

	it("leaves a qualification at yes or no", () => {
		const objectives: BoardObjective[] = [
			{ id: "qualify", kind: "qualify", to: ["worlds"] },
		];
		expect(
			judged(season(league(8)), objectives, [
				{ objective: "qualify", met: false, qualified: null },
			]),
		).toEqual([{ id: "qualify", met: false }]);
	});
});

describe("clubs that fall in the same round of two brackets (#2236)", () => {
	const real = seasonBody("real", loadRealContent());
	const LPL = real.competitions.find(({ id }) => id === "LPL");
	if (!LPL) throw new Error("no LPL");
	/** Whoever is not named here finished in a group before these. */
	const clubs = (prefix: string, count: number) =>
		Array.from({ length: count }, (_, n) => `${prefix}${n + 1}`);

	/** How near each of `named` was to the playoffs of `split`, and its place. */
	function toPlayoffs(
		split: string,
		order: Readonly<Record<string, readonly string[]>>,
		named: readonly string[],
	) {
		const stages = new Map(
			Object.entries(order).map(([stage, teams]) => [
				stageKey({ competition: "LPL", stage }),
				{
					done: true,
					standings: { rows: teams.map((team, n) => ({ team, rank: n + 1 })) },
				} as unknown as BoardStage,
			]),
		);
		const season = {
			...{ year: 2026, formats: [LPL], stages, qualifications: new Map() },
			graph: {
				teams: new Map(named.map((id) => [id, { id, competition: "LPL" }])),
			},
		} as unknown as Parameters<typeof resolveObjectives>[0];
		const objective = {
			...{ id: "split", kind: "placement", competition: "LPL", split },
			target: "playoffs",
		} as Placement;
		return named.map((team) => {
			const verdicts = resolveObjectives(season, team, [objective], []);
			const [verdict] = judged(season, [objective], verdicts);
			const [{ placement } = { placement: 0 }] = verdicts as {
				placement: number;
			}[];
			return [placement, verdict?.met, verdict?.grade];
		});
	}

	it("judges both losers of the LPL's last play-in alike", () => {
		const top = clubs("top", 6);
		const order = {
			"split-3-high": [...top, "seven", "eight"],
			"split-3-low": ["a", "b", "c", "d"],
			"knights-road-1": ["seven", "b"],
			"knights-road-2": ["eight", "a"],
			"grand-finals": [...top, "seven", "eight"],
		};
		expect(toPlayoffs("summer", order, ["a", "b", "c"])).toEqual([
			[9, false, "oneRound"],
			[10, false, "oneRound"],
			// Out of the groups: it never played for the place.
			[11, false, undefined],
		]);
	});

	it("judges the four losers of its spring play-in alike", () => {
		const top = clubs("top", 8);
		const low = clubs("low", 6);
		const order = {
			"split-2-high": top,
			"split-2-low": low,
			...Object.fromEntries(
				[1, 2, 3, 4].map((n) => [
					`split-2-playin-${n}`,
					[`top${n + 4}`, `low${5 - n}`],
				]),
			),
			"split-2-playoffs": top,
		};
		expect(toPlayoffs("spring", order, low)).toEqual([
			[9, false, "oneRound"],
			[10, false, "oneRound"],
			[11, false, "oneRound"],
			[12, false, "oneRound"],
			[13, false, undefined],
			[14, false, undefined],
		]);
	});

	it("judges its two winter ladders alike, round by round", () => {
		const top = clubs("top", 4);
		const [a, b] = [clubs("a", 4), clubs("b", 4)];
		const order = {
			"split-1-high": [...top, "a1", "b1"],
			"split-1-mid": ["b2", "a2", "a3", "b3"],
			"split-1-low": ["b4", "a4", "x", "y"],
			"split-1-ladder-a": a,
			"split-1-ladder-b": b,
			"split-1-playoffs": [...top, "a1", "a2", "b1", "b2"],
		};
		expect(toPlayoffs("winter", order, ["b3", "b4", "a3", "a4", "x"])).toEqual([
			[9, false, "oneRound"],
			[10, false, undefined],
			[11, false, "oneRound"],
			[12, false, undefined],
			[13, false, undefined],
		]);
	});
});

it("a better place never leaves less trust, whatever else happened (property)", async () => {
	const others = fc.array(
		fc.record({
			met: fc.boolean(),
			near: fc.boolean(),
		}),
		{ maxLength: 4 },
	);
	await fc.assert(
		fc.property(
			fc.constantFrom(...TARGETS),
			fc.integer({ min: 4, max: 16 }),
			fc.integer({ min: 2, max: 8 }),
			fc.constantFrom("singleElim", "doubleElim", "roundRobin"),
			others,
			others,
			fc.nat(),
			(target, teams, cut, type, past, rest, at) => {
				const size = min(cut, teams);
				const format = league(size, type);
				const plain = (list: readonly { met: boolean; near: boolean }[]) =>
					list.map(
						({ met, near }, n): Judged => ({
							id: `${n}`,
							met,
							...(!met && near && { grade: "onePlace" as const }),
						}),
					);
				const trustAt = (place: number) => {
					const [mine] = judged(
						season(format, teams),
						[asked(target)],
						[
							{
								objective: "L",
								met: meets(target, place, size, teams),
								placement: place,
							},
						],
					);
					if (!mine) throw new Error("no verdict");
					const objectives = plain(rest);
					objectives.splice(at % (objectives.length + 1), 0, mine);
					return boardTrust([
						{ season: 1, objectives: plain(past) },
						{ season: 2, objectives },
					]).trust;
				};
				const trusts = Array.from({ length: teams }, (_, n) => trustAt(n + 1));
				expect(trusts).toEqual([...trusts].sort((a, b) => b - a));
			},
		),
		{ numRuns: 500 },
	);
});
