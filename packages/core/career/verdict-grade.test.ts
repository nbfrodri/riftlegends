import type { BoardObjective, Competition } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { stageKey } from "../competition/stage-model";
import { min } from "../math/int";
import type { BoardStage, PlayedSplits } from "./objectives";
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
			{ id: "regular", play: { type: "roundRobin", size: 16 } },
			{ id: "playoffs", play: { type, size } },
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
