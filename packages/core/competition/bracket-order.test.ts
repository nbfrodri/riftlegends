import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
	type BestOf,
	type Bracket,
	buildDoubleElim,
	buildSingleElim,
} from "./bracket";
import { type BracketState, resolveBracket } from "./bracket-state";
import { bracketOrder, drawnPlaceKey } from "./qualification";

// #1299: teams knocked out in the same round of a bracket are placed by their
// seed, whatever series they lost.

const bo = (n: number): BestOf[] => Array(n).fill(3);
const teamsOf = (n: number) => Array.from({ length: n }, (_, i) => `t${i + 1}`);

const single = (size: number) => {
	let rounds = 0;
	for (let p = 1; p < size; p *= 2) rounds += 1;
	return buildSingleElim({ type: "singleElim", size, bestOf: bo(rounds) });
};

/** Standard double brackets: [size, upper rounds, drop, lower rounds]. */
const DOUBLE_CASES: [number, number, (number | null)[][], number][] = [
	[4, 2, [[0, 0], [1]], 2],
	[6, 3, [[0, 0], [0, 0], [2]], 3],
	[8, 3, [[0, 0, 0, 0], [1, 1], [3]], 4],
	[16, 4, [Array(8).fill(0), Array(4).fill(1), [3, 3], [5]], 6],
];

const double = (
	[size, upper, drop, lower]: (typeof DOUBLE_CASES)[number],
	grandFinal: 5 | null,
	reset: boolean,
) =>
	buildDoubleElim({
		type: "doubleElim",
		size,
		upper: bo(upper),
		lower: bo(lower),
		drop,
		lowerSeeds: [],
		grandFinal,
		reset,
	});

/** Plays every ready match; `pick(a, b)` returns true when a wins. */
const play = (
	bracket: Bracket,
	teams: string[],
	pick: (a: string, b: string) => boolean,
): BracketState => {
	const results: Record<string, string> = {};
	for (;;) {
		const state = resolveBracket(bracket, teams, results);
		const next = state.matches.find((m) => m.status === "ready");
		if (!next) return state;
		const [a, b] = [next.teamA as string, next.teamB as string];
		results[next.id] = pick(a, b) ? a : b;
	}
};

/** The series each team went out in: the last one it lost. */
const knockedOut = (state: BracketState) => {
	const out = new Map<string, { round: string; index: number }>();
	for (const [index, m] of state.matches.entries()) {
		if (m.status === "done" && m.loser !== null) {
			out.set(m.loser, { round: `${m.side}:${m.round}`, index });
		}
	}
	return out;
};

const expectSeedOrderWithinRounds = (state: BracketState, teams: string[]) => {
	const order = bracketOrder(state) ?? [];
	expect([...order].sort()).toEqual([...teams].sort());
	const out = knockedOut(state);
	const placed = order.filter(
		(team) => team !== state.champion && team !== order[1],
	);
	for (const [i, a] of placed.entries()) {
		for (const b of placed.slice(i + 1)) {
			const [outA, outB] = [out.get(a), out.get(b)];
			if (outA?.round === outB?.round) {
				expect(teams.indexOf(a)).toBeLessThan(teams.indexOf(b));
			} else {
				// Across rounds, whoever went out later places higher.
				expect(outA?.index).toBeGreaterThan(outB?.index ?? 0);
			}
		}
	}
};

describe("bracketOrder", () => {
	it("places the two semifinal losers by seed, whichever semifinal each lost", () => {
		const teams = teamsOf(4);
		// The top seeds lose both semifinals: t1 to t4 and t2 to t3.
		const upsets = play(single(4), teams, (a, b) => a > b);
		expect(bracketOrder(upsets)?.slice(2)).toEqual(["t1", "t2"]);
		// The favourites win: t3 and t4 lose the semifinals.
		const favourites = play(single(4), teams, (a, b) => a < b);
		expect(bracketOrder(favourites)?.slice(2)).toEqual(["t3", "t4"]);
	});

	it("places the quarterfinal losers by seed", () => {
		const teams = teamsOf(8);
		const state = play(single(8), teams, (a, b) => a > b);
		const order = bracketOrder(state) ?? [];
		const quarters = new Set(
			state.matches.filter((m) => m.round === 1).map((m) => m.loser as string),
		);
		const placed = order.filter((team) => quarters.has(team));
		expect(placed).toEqual(
			[...quarters].sort((a, b) => teams.indexOf(a) - teams.indexOf(b)),
		);
		expect(order.slice(4)).toEqual(placed);
	});

	it("with a place key, ties go by the key and the bracket seed only last", () => {
		const teams = teamsOf(4);
		// t1 and t2 lose the semifinals.
		const state = play(single(4), teams, (a, b) => a > b);
		const key = (keys: Record<string, number[]>) =>
			drawnPlaceKey(
				Object.entries(keys).map(([team, [tier]]) => ({
					team,
					tier: tier as number,
				})),
				Object.entries(keys).map(([team, [, place]]) => ({
					team,
					source: { kind: "qualified" as const, place: place as number },
				})),
			);
		// A better pot first, whatever the seed.
		expect(
			bracketOrder(state, key({ t1: [2, 1], t2: [1, 1] }))?.slice(2),
		).toEqual(["t2", "t1"]);
		// Same pot: the better standing in its league.
		expect(
			bracketOrder(state, key({ t1: [1, 2], t2: [1, 1] }))?.slice(2),
		).toEqual(["t2", "t1"]);
		// Same pot and standing: the bracket seed.
		expect(
			bracketOrder(state, key({ t1: [1, 1], t2: [1, 1] }))?.slice(2),
		).toEqual(["t1", "t2"]);
	});

	it("a played series without priority is a bug and throws", () => {
		const state = play(single(4), teamsOf(4), (a, b) => a < b);
		const broken = {
			...state,
			matches: state.matches.map((m) => ({ ...m, priority: null })),
		};
		expect(() => bracketOrder(broken)).toThrow(RangeError);
	});

	const results = fc.array(fc.boolean(), { minLength: 64, maxLength: 64 });
	const picker = (flags: boolean[]) => {
		let i = 0;
		return () => flags[i++ % flags.length] as boolean;
	};

	it("property: single elim ties within a round always resolve by seed", async () => {
		await fc.assert(
			fc.property(fc.integer({ min: 2, max: 32 }), results, (size, flags) => {
				const teams = teamsOf(size);
				const state = play(single(size), teams, picker(flags));
				expectSeedOrderWithinRounds(state, teams);
			}),
		);
	});

	it("property: double elim and GSL ties within a round always resolve by seed", async () => {
		await fc.assert(
			fc.property(
				fc.constantFrom(...DOUBLE_CASES),
				fc.constantFrom<5 | null>(5, null),
				fc.boolean(),
				results,
				(format, grandFinal, reset, flags) => {
					const teams = teamsOf(format[0]);
					const bracket = double(
						format,
						grandFinal,
						reset && grandFinal !== null,
					);
					const state = play(bracket, teams, picker(flags));
					expectSeedOrderWithinRounds(state, teams);
				},
			),
		);
	});
});
