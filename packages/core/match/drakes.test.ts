import { DRAKES, type Drake, type MatchEvent } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { drakeOrder, stampDrake } from "./drakes";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch, playMinute } from "./loop";
import { soulOf } from "./objective-state";
import {
	applyEvents,
	createMatch,
	type MatchSetup,
	type MatchState,
} from "./state";

// The elemental order of plan 35 (#910): the first two dragons are of two
// elements, the third sets the map's and from then on every dragon and the
// soul are of it. No type has an effect yet.

const seeds = fc.integer({ min: 0, max: 0x7fffffff });
const games = fc.integer({ min: 1, max: 5 });

const take = (side: "blue" | "red", minute: number): MatchEvent => ({
	game: 1,
	minute,
	second: 0,
	kind: "dragon",
	side,
	zone: "dragon-pit",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
});

/** The state after `sides` take a dragon each, and the types they took. */
function takeAll(start: MatchState, sides: readonly ("blue" | "red")[]) {
	const types: (Drake | undefined)[] = [];
	const state = sides.reduce((current, side, i) => {
		const event = stampDrake(current, take(side, 6 + 5 * i));
		types.push(event.drake);
		return applyEvents(current, [event]);
	}, start);
	return { state, types };
}

/** Every type and soul worth the infernal's, and no haste: types without effect. */
function alike(drakes: MatchSetup["match"]["rules"]["drakes"]) {
	const every = <T>(value: T) =>
		Object.fromEntries(DRAKES.map((drake) => [drake, value])) as Record<
			Drake,
			T
		>;
	return {
		...drakes,
		dragon: every(drakes.dragon.infernal),
		soul: every(drakes.soul.infernal),
		hextechHaste: 0,
	};
}

/** Every event of a game whose map has `order`, on the same streams. */
function playWith(
	order: MatchState["context"]["drakeOrder"],
	seed: number,
	flat = false,
) {
	const setup = matchSetup({ seed });
	const { rules } = setup.match;
	const start = createMatch(
		flat
			? {
					...setup,
					match: {
						...setup.match,
						rules: { ...rules, drakes: alike(rules.drakes) },
					},
				}
			: setup,
	);
	let state: MatchState = {
		...start,
		context: { ...start.context, drakeOrder: order },
	};
	const events: MatchEvent[] = [];
	while (state.winner === null) {
		const next = playMinute(state, MATCH_CONTESTS);
		events.push(...next.events);
		state = next.state;
	}
	return { state, events };
}

describe("the elemental order of the map (#910)", () => {
	it("O7 · the first, the second and the map's dragon are of three elements", async () => {
		await fc.assert(
			fc.property(seeds, games, (seed, game) => {
				const order = drakeOrder(seed, game);
				expect(new Set(order).size).toBe(3);
				for (const drake of order) expect(DRAKES).toContain(drake);
			}),
		);
	});

	it("O7 · from the third on every dragon is the map's, whoever takes them", async () => {
		const start = createMatch(matchSetup());
		const [first, second, map] = start.context.drakeOrder;
		await fc.assert(
			fc.property(
				fc.array(fc.constantFrom("blue" as const, "red" as const), {
					maxLength: 6,
				}),
				(sides) => {
					const { types } = takeAll(start, sides);
					expect(types).toEqual(
						sides.map((_, i) => (i === 0 ? first : i === 1 ? second : map)),
					);
				},
			),
		);
	});

	it("O7 · a game of two dragons has two elements and no soul", () => {
		const start = createMatch(matchSetup());
		const { state } = takeAll(start, ["blue", "red"]);
		const [first, second] = start.context.drakeOrder;
		expect(state.blue.drakes).toEqual([first]);
		expect(state.red.drakes).toEqual([second]);
		expect(soulOf(state.blue)).toBeUndefined();
	});

	it("O7 · three each and one more: the soul is of the map's element", () => {
		const start = createMatch(matchSetup());
		const { state } = takeAll(start, [
			"blue",
			"red",
			"blue",
			"red",
			"blue",
			"red",
			"red",
		]);
		const [first, second, map] = start.context.drakeOrder;
		expect(state.blue.drakes).toEqual([first, map, map]);
		expect(state.red.drakes).toEqual([second, map, map, map]);
		expect(soulOf(state.blue)).toBeUndefined();
		expect(soulOf(state.red)).toBe(map);
		// The order the game started with is not touched.
		expect(state.context.drakeOrder).toEqual([first, second, map]);
	});

	it("O8 · each element is the first and the map's in 14 to 19 % of 6,000 games", () => {
		const orders = Array.from({ length: 6000 }, (_, seed) =>
			drakeOrder(seed, 1),
		);
		for (const drake of DRAKES) {
			for (const place of [0, 2]) {
				const share =
					orders.filter((order) => order[place] === drake).length / 6000;
				expect(share).toBeGreaterThan(0.14);
				expect(share).toBeLessThan(0.19);
			}
		}
	});

	it("O9 · a seed and a game always give the same order, on every system", () => {
		expect([1, 2, 3].map((game) => drakeOrder(42, game))).toEqual([
			["infernal", "ocean", "mountain"],
			["hextech", "mountain", "infernal"],
			["hextech", "ocean", "infernal"],
		]);
		expect(createMatch(matchSetup({ seed: 42 })).context.drakeOrder).toEqual(
			drakeOrder(42, 1),
		);
	});

	it("types every dragon the simulation takes and no other event", () => {
		for (let seed = 1; seed <= 12; seed++) {
			const { state, events } = playMatch(matchSetup({ seed }), MATCH_CONTESTS);
			const order = drakeOrder(seed, 1);
			const dragons = events.filter((e) => e.kind === "dragon");
			expect(dragons.map((e) => e.drake)).toEqual(
				dragons.map((_, i) => order[i < 2 ? i : 2]),
			);
			for (const e of events)
				if (e.kind !== "dragon") expect(e).not.toHaveProperty("drake");
			for (const side of ["blue", "red"] as const)
				expect(state[side].drakes).toEqual(
					dragons.filter((e) => e.side === side).map((e) => e.drake),
				);
		}
	});

	it("refuses to take a dragon without its element", () => {
		expect(() =>
			applyEvents(createMatch(matchSetup()), [take("blue", 6)]),
		).toThrow(/drake/);
	});

	it("O10 · the elements act only through their effects: alike, another order gives the same game", () => {
		const untyped = (events: readonly MatchEvent[]) =>
			events.map(({ drake: _, ...e }) => e);
		for (const seed of [42, 1, 2, 3]) {
			const fire = playWith(["infernal", "ocean", "mountain"], seed, true);
			const wind = playWith(["cloud", "hextech", "chemtech"], seed, true);
			expect(untyped(wind.events)).toEqual(untyped(fire.events));
			expect(wind.state.winner).toBe(fire.state.winner);
			expect(wind.state.blue.gold).toBe(fire.state.blue.gold);
			expect(wind.state.red.gold).toBe(fire.state.red.gold);
		}
	});
});

describe("the effects of the elements (#911)", () => {
	it("change the game: another order with their effects plays another one", () => {
		const changed = [42, 1, 2, 3].some((seed) => {
			const fire = playWith(["infernal", "ocean", "mountain"], seed);
			const wind = playWith(["cloud", "hextech", "chemtech"], seed);
			return (
				JSON.stringify(fire.events.map(({ drake: _, ...e }) => e)) !==
				JSON.stringify(wind.events.map(({ drake: _, ...e }) => e))
			);
		});
		expect(changed).toBe(true);
	});
});
