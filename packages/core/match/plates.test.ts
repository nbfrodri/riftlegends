import { describe, expect, it } from "vitest";
import { lazy } from "../test/lazy";
import { structureEvent } from "./contests/structures";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { applyEvents, createMatch, LANES, type Lane } from "./state";

// Plan 45, E3 (#1397): in 26.01 the three lane towers have five plates each
// and the last one falls with the tower (pro: 97 % of lane towers), so a
// tower takes the plates it has left with it. Each plate pays once: the
// tower's gold is that of the rules less the plates already taken of it.

const { economy } = fictionalMatchContent.rules;
const PLATE_GOLD = 120;

const fell = (tier: 1 | 2 | 3 | 4, platesLost: number) =>
	structureEvent(
		{ kind: "tower", tier },
		"top",
		"blue",
		{
			towers: { top: tier - 1, mid: 0, bot: 0 },
			inhibitors: { top: 0, mid: 0, bot: 0 },
			nexusTowers: [0, 0],
			plates: { top: platesLost, mid: 0, bot: 0 },
		},
		30,
		economy,
		{ side: "blue", second: 10, kills: [], chance: 5000, causes: [] },
	).event;

describe("V10 · a lane tower falls with the plates it has left", () => {
	it("an untouched tower takes its five plates and pays the rules' tower gold", () => {
		for (const tier of [1, 2, 3] as const) {
			const event = fell(tier, 0);
			expect(event.plates).toEqual({ blue: 5, red: 0 });
			expect(event.gold.blue).toBe(economy.tower);
		}
	});

	it("a tower with plates taken keeps the rest and pays less by the plates' gold", () => {
		const event = fell(1, 3);
		expect(event.plates).toEqual({ blue: 2, red: 0 });
		expect(event.gold.blue).toBe(economy.tower - 3 * PLATE_GOLD);
	});

	it("a nexus tower has no plates", () => {
		const event = fell(4, 0);
		expect(event.plates).toBeUndefined();
		expect(event.gold.blue).toBe(economy.tower);
	});
});

const games = lazy(() =>
	Array.from({ length: 60 }, (_, seed) =>
		playMatch(matchSetup({ seed }), MATCH_CONTESTS),
	),
);

describe("V10 · plates over whole games", () => {
	it("every lane tower that falls has lost its five plates, and none falls from a fallen one", () => {
		let towers = 0;
		for (const [seed, { events }] of games().entries()) {
			let state = createMatch(matchSetup({ seed }));
			const taken: Record<string, number> = {};
			for (const e of events) {
				const lane = e.zone.slice("lane-".length) as Lane;
				const key = `${e.side}-${lane}`;
				const plates = e.plates?.[e.side] ?? 0;
				if (plates > 0) {
					expect(LANES).toContain(lane);
					expect(
						state[e.side === "blue" ? "red" : "blue"].towers[lane],
					).toBeLessThan(3);
					taken[key] = (taken[key] ?? 0) + plates;
					expect(taken[key]).toBeLessThanOrEqual(5);
				}
				if (e.kind === "tower" && e.tier !== undefined && e.tier <= 3) {
					towers++;
					expect(taken[key]).toBe(5);
					taken[key] = 0;
				}
				state = applyEvents({ ...state, minute: e.minute }, [e]);
			}
		}
		expect(towers).toBeGreaterThan(300);
	});
});
