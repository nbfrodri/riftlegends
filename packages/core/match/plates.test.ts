import { describe, expect, it } from "vitest";
import { structureEvent } from "./contests/structure-fall";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { applyEvents, createMatch, LANES, type Lane } from "./state";

// Plan 45, E3 (#1397): in 26.01 the three lane towers have five plates each
// and the last one falls with the tower (pro: 97 % of lane towers), so a
// tower takes the plates it has left with it. Each plate pays once: an outer
// tower's gold is that of the rules less the plates already taken of it. The
// deeper ones pay the global gold of the patch alone (#1301).

const { economy } = fictionalMatchContent.rules;
const PLATE_GOLD = 120;

/** A side's map as the game starts. */
const { red: intact } = createMatch(matchSetup());

const fell = (tier: 1 | 2 | 3 | 4, platesLost: number) =>
	structureEvent(
		{ kind: "tower", tier },
		"top",
		"blue",
		{
			...intact,
			towers: { top: tier - 1, mid: 0, bot: 0 },
			towerSeconds: { top: [60, 120].slice(0, tier - 1), mid: [], bot: [] },
			plates: { top: platesLost, mid: 0, bot: 0 },
		},
		30,
		economy,
		{ side: "blue", second: 10, kills: [], chance: 5000, causes: [] },
	).event;

describe("V10 · a lane tower falls with the plates it has left", () => {
	it("an untouched tower takes its five plates and pays the rules' gold of its level", () => {
		for (const tier of [1, 2, 3] as const) {
			const event = fell(tier, 0);
			expect(event.plates).toEqual({ blue: 5, red: 0 });
			expect(event.gold.blue).toBe(economy.tower[tier - 1]);
		}
	});

	it("an outer tower with plates taken keeps the rest and pays less by the plates' gold", () => {
		const event = fell(1, 3);
		expect(event.plates).toEqual({ blue: 2, red: 0 });
		expect(event.gold.blue).toBe(economy.tower[0] - 3 * PLATE_GOLD);
	});

	it("a deeper tower pays the same whatever its plates (#1301)", () => {
		for (const tier of [2, 3] as const) {
			const event = fell(tier, 3);
			expect(event.plates).toEqual({ blue: 2, red: 0 });
			expect(event.gold.blue).toBe(economy.tower[tier - 1]);
		}
	});

	it("a nexus tower has no plates", () => {
		const event = fell(4, 0);
		expect(event.plates).toBeUndefined();
		expect(event.gold.blue).toBe(economy.tower[3]);
	});
});

// 60 games in four parts of 15, each in its own test: one test of 60 took
// 2.6 s idle and went past 5 s with the CPU busy.
const PART = 15;

describe("V10 · plates over whole games", () => {
	it.each([0, 1, 2, 3])(
		"every lane tower that falls has lost its five plates, and no tower loses more (part %i)",
		(part) => {
			let towers = 0;
			for (let seed = part * PART; seed < (part + 1) * PART; seed++) {
				const { events } = playMatch(matchSetup({ seed }), MATCH_CONTESTS);
				let state = createMatch(matchSetup({ seed }));
				// Count by tier: a siege or a fall says the tower it is of, and a
				// lane contest takes plates of the loser's standing tower.
				const taken = new Map<string, number>();
				for (const e of events) {
					const lane = e.zone.slice("lane-".length) as Lane;
					const plates = e.plates?.[e.side] ?? 0;
					const tier =
						e.kind === "lane"
							? state[e.side === "blue" ? "red" : "blue"].towers[lane] + 1
							: e.tier;
					const key = `${e.side}-${lane}-${tier}`;
					if (plates > 0) {
						expect(LANES).toContain(lane);
						expect(tier).toBeLessThanOrEqual(3);
						taken.set(key, (taken.get(key) ?? 0) + plates);
						expect(taken.get(key)).toBeLessThanOrEqual(5);
					}
					if (e.kind === "tower" && e.tier !== undefined && e.tier <= 3) {
						towers++;
						expect(taken.get(key)).toBe(5);
					}
					state = applyEvents({ ...state, minute: e.minute }, [e]);
				}
			}
			expect(towers).toBeGreaterThan(75);
		},
	);
});
