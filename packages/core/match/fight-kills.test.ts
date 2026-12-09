import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { exchangeChances } from "./contests/exchange";
import { matchSetup } from "./fixtures/setup";
import { createMatch } from "./state";

// Plan 39 (#1192): the kills of a fight follow how uneven it was. A clear
// fight is clean, and can be an ace of five; an even one is a trade.
describe("kills by the margin of the fight (F1, F2)", () => {
	const states = [0, 7, 42].map((seed) => createMatch(matchSetup({ seed })));
	const chance = fc.integer({ min: 1, max: 9999 });

	it("a clearer win never costs the loser fewer kills nor the winner more", () => {
		fc.assert(
			fc.property(
				fc.constantFrom(...states),
				fc.constantFrom("blue" as const, "red" as const),
				chance,
				chance,
				(state, loser, a, b) => {
					const [low, high] = a < b ? [a, b] : [b, a];
					const soft = exchangeChances(state, loser, low);
					const clear = exchangeChances(state, loser, high);
					expect(clear.loser).toBeGreaterThanOrEqual(soft.loser);
					expect(clear.winner).toBeLessThanOrEqual(soft.winner);
				},
			),
		);
	});

	it("keeps every chance between 0 and 10,000", () => {
		fc.assert(
			fc.property(
				fc.constantFrom(...states),
				fc.constantFrom("blue" as const, "red" as const),
				chance,
				(state, loser, winner) => {
					for (const value of Object.values(
						exchangeChances(state, loser, winner),
					)) {
						expect(value).toBeGreaterThanOrEqual(0);
						expect(value).toBeLessThanOrEqual(10_000);
					}
				},
			),
		);
	});

	it("an upset counts as an even fight", () => {
		const [state] = states;
		if (!state) throw new Error("No state");
		expect(exchangeChances(state, "red", 2000)).toEqual(
			exchangeChances(state, "red", 5000),
		);
	});

	it("a clear fight costs the loser far more than an even one", () => {
		const [state] = states;
		if (!state) throw new Error("No state");
		const even = exchangeChances(state, "red", 5000);
		const clear = exchangeChances(state, "red", 9900);
		expect(clear.loser).toBeGreaterThan(even.loser * 3);
		expect(clear.loser).toBeGreaterThan(clear.winner);
	});
});
