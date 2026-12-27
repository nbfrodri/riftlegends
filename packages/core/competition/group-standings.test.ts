import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { computeGroupStandings } from "./group-standings";

const input = {
	groups: [
		["a", "b"],
		["x", "y"],
	],
	cuts: { winner: [1], loser: [] },
	criteria: ["seriesWins", "tiebreakerSeries", "draw"],
	rootSeed: 42,
	scope: { competition: 0, season: 2026, stage: 0 },
} as const;

const series = (a: string, b: string, groupPoints = 1) => ({
	a,
	b,
	winsA: 2,
	winsB: 1,
	groupPoints,
});

const record = ({ rows }: ReturnType<typeof computeGroupStandings>["winner"]) =>
	rows.map(({ team, seriesWins, seriesLosses, gameWins, gameLosses }) => [
		team,
		seriesWins,
		seriesLosses,
		gameWins,
		gameLosses,
	]);

describe("cross-group standings", () => {
	it("awards the group win by weighted points and ranks teams by ordinary series wins", async () => {
		await fc.assert(
			fc.property(fc.integer({ min: 3, max: 20 }), (superWeekPoints) => {
				const results = [
					series("a", "x"),
					series("a", "y"),
					series("x", "b", superWeekPoints),
				];
				const table = computeGroupStandings({ ...input, results });
				expect(table.winner.points).toBe(superWeekPoints);
				expect(table.loser.points).toBe(2);
				expect(record(table.winner)).toEqual([
					["x", 1, 1, 3, 3],
					["y", 0, 1, 1, 2],
				]);
				expect(record(table.loser)).toEqual([
					["a", 2, 0, 4, 2],
					["b", 0, 1, 1, 2],
				]);
				expect(
					computeGroupStandings({
						...input,
						groups: [input.groups[1], input.groups[0]],
						results: results.map(({ a, b, winsA, winsB, groupPoints }) => ({
							a: b,
							b: a,
							winsA: winsB,
							winsB: winsA,
							groupPoints,
						})),
					}),
				).toEqual(table);
			}),
		);
	});

	it.each([false, true])(
		"runs the winner's cut tiebreaker independently of the loser (swap groups %s)",
		(swap) => {
			const results = [series("a", "x"), series("b", "y")];
			const groups = swap
				? ([input.groups[1], input.groups[0]] as const)
				: input.groups;
			const tied = computeGroupStandings({ ...input, groups, results });
			expect(tied.winner.pending).toEqual([{ a: "a", b: "b" }]);
			expect(tied.loser.pending).toEqual([]);

			const settled = computeGroupStandings({
				...input,
				groups,
				results,
				tiebreakerResults: [series("b", "a"), series("y", "x")],
			});
			expect(settled.winner.pending).toEqual([]);
			expect(settled.winner.rows[0]).toMatchObject({
				team: "b",
				rank: 1,
				seriesWins: 1,
				explanation: { criterion: "tiebreakerSeries" },
			});
			expect(settled.loser).toEqual(tied.loser);
		},
	);

	it("draws the group winner from the stage seed when group points are level", () => {
		const results = [series("a", "x", 2), series("x", "b"), series("y", "a")];
		const winners = Array.from({ length: 16 }, (_, rootSeed) => {
			const options = { ...input, rootSeed, results };
			const table = computeGroupStandings(options);
			expect([table.winner.points, table.loser.points]).toEqual([2, 2]);
			expect(
				computeGroupStandings({ ...options, results: [...results].reverse() }),
			).toEqual(table);
			return table.winner.rows.map(({ team }) => team).sort();
		});

		expect(winners).toContainEqual(["a", "b"]);
		expect(winners).toContainEqual(["x", "y"]);
	});

	it.each([series("a", "b"), series("x", "y"), series("a", "outsider")])(
		"rejects $a versus $b because the series must cross the groups",
		(result) => {
			expect(() =>
				computeGroupStandings({ ...input, results: [result] }),
			).toThrow(RangeError);
		},
	);

	it.each([0, -1, 1.5, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
		"rejects an invalid weight of %s group points",
		(points) => {
			expect(() =>
				computeGroupStandings({
					...input,
					results: [series("a", "x", points)],
				}),
			).toThrow(RangeError);
		},
	);
});
