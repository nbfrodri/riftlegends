import { describe, expect, it } from "vitest";
import { buildDoubleElim, buildSingleElim } from "./bracket";
import { bracketRounds, seriesRound } from "./schedule-rounds";

// #679: the calendar names the round of each series as the bracket and Swiss
// views do: matchday, Swiss round, tiebreaker or the round of a bracket.

describe("seriesRound", () => {
	it("reads matchdays, Swiss rounds and tiebreakers from the series id", () => {
		expect(seriesRound("round-4-2")).toEqual({ kind: "matchday", n: 4 });
		expect(seriesRound("swiss-3-1")).toEqual({ kind: "swiss", n: 3 });
		expect(seriesRound("tie-0")).toEqual({ kind: "tiebreaker" });
		expect(seriesRound("something")).toBeUndefined();
	});
});

describe("bracketRounds", () => {
	it("names single elimination rounds from the end and numbers shared rounds", () => {
		const rounds = bracketRounds(
			buildSingleElim({ type: "singleElim", size: 8, bestOf: [3, 3, 5] }),
		);
		expect([...rounds.values()]).toEqual([
			{ kind: "quarterfinal", index: 1 },
			{ kind: "quarterfinal", index: 2 },
			{ kind: "quarterfinal", index: 3 },
			{ kind: "quarterfinal", index: 4 },
			{ kind: "semifinal", index: 1 },
			{ kind: "semifinal", index: 2 },
			{ kind: "final" },
		]);
		const sixteen = bracketRounds(
			buildSingleElim({ type: "singleElim", size: 16, bestOf: [1, 1, 3, 5] }),
		);
		expect([...sixteen.values()][0]).toEqual({
			kind: "round",
			n: 1,
			index: 1,
		});
	});

	it("leaves out the round of a stage that is a single series: its stage names it", () => {
		const rounds = bracketRounds(
			buildSingleElim({ type: "singleElim", size: 2, bestOf: [5] }),
		);
		expect(rounds.size).toBe(0);
	});

	it("names the upper, lower and grand final rounds of a double elimination", () => {
		const bracket = buildDoubleElim({
			type: "doubleElim",
			size: 4,
			upper: [3, 3],
			lower: [3, 5],
			drop: [[0, 0], [1]],
			lowerSeeds: [],
			grandFinal: 5,
			reset: false,
		});
		const rounds = bracketRounds(bracket);
		const of = (side: string, round: number) =>
			bracket.matches
				.filter((match) => match.side === side && match.round === round)
				.map(({ id }) => rounds.get(id));
		expect(of("upper", 1)).toEqual([
			{ kind: "upperRound", n: 1, index: 1 },
			{ kind: "upperRound", n: 1, index: 2 },
		]);
		expect(of("upper", 2)).toEqual([{ kind: "upperFinal" }]);
		expect(of("lower", 1)).toEqual([{ kind: "lowerRound", n: 1 }]);
		expect(of("lower", 2)).toEqual([{ kind: "lowerFinal" }]);
		expect(of("final", 1)).toEqual([{ kind: "grandFinal" }]);
	});
});
