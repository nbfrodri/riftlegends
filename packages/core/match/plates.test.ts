import { describe, expect, it } from "vitest";
import { siegeEvent } from "./contests/siege";
import { structureEvent } from "./contests/structure-fall";
import { paidByRole } from "./economy";
import { fictionalMatchContent } from "./fixtures/content";
import { plateWorth } from "./fixtures/plate-gold";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { gameSecond } from "./player-state";
import { applyEvents, createMatch, LANES, type Lane } from "./state";

// Plan 45, E3 (#1397): in 26.01 the three lane towers have five plates each
// and the last one falls with the tower (pro: 97 % of lane towers), so a
// tower takes the plates it has left with it. Each plate pays once, whatever
// the tower (#2186): its gold is that of the rules less the plates already
// taken of it. An outer one is worth less from 11:00 on (#2270).

const { economy } = fictionalMatchContent.rules;

/** A side's map as the game starts. */
const { red: intact } = createMatch(matchSetup());

/** Second 10 of minute 10: the plates are still worth their 120. */
const EARLY = 10;

const fell = (
	tier: 1 | 2 | 3 | 4,
	platesLost: number,
	minute = EARLY,
	second = 10,
) =>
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
		minute,
		economy,
		{ side: "blue", second, kills: [], chance: 5000, causes: [] },
	).event;

describe("V10 · a lane tower falls with the plates it has left", () => {
	it("an untouched tower takes its five plates and pays the rules' gold of its level", () => {
		for (const tier of [1, 2, 3] as const) {
			const event = fell(tier, 0);
			expect(event.plates).toEqual({ blue: 5, red: 0 });
			expect(event.gold.blue).toBe(economy.tower[tier - 1]);
		}
	});

	it("a tower with plates taken keeps the rest and pays less by the plates' gold", () => {
		for (const tier of [1, 2, 3] as const) {
			const event = fell(tier, 3);
			expect(event.plates).toEqual({ blue: 2, red: 0 });
			expect(event.gold.blue).toBe((economy.tower[tier - 1] ?? 0) - 3 * 120);
		}
	});

	it("a nexus tower has no plates", () => {
		const event = fell(4, 0);
		expect(event.plates).toBeUndefined();
		expect(event.gold.blue).toBe(economy.tower[3]);
	});
});

/** The minutes of the clock and what a plate of an outer tower is worth in each. */
const WORTH = [
	["10:00", 120],
	["11:00", 120],
	["11:59", 120],
	["12:00", 110],
	["12:59", 110],
	["13:00", 100],
	["14:00", 90],
	["14:59", 90],
	["15:00", 80],
	["16:00", 80],
	["40:00", 80],
] as const;

/** The minute and second of an event at `clock`: 12:30 is second 30 of minute 13. */
const moment = (clock: string) => {
	const [minutes = 0, second = 0] = clock.split(":").map(Number);
	return { minute: minutes + 1, second };
};

const sieged = (tier: 1 | 2 | 3, taken: number, clock: string) =>
	siegeEvent({
		winner: "blue",
		lane: "top",
		tier,
		taken,
		...moment(clock),
		told: { chance: 5000, causes: [] },
	}).gold;

describe("a plate of an outer tower is worth 10 less a minute from 11:00, down to 80 (#2270)", () => {
	it.each(WORTH)("at %s it pays %i, taken or fallen", (clock, worth) => {
		const { minute, second } = moment(clock);
		for (const taken of [1, 2, 3, 4])
			expect(sieged(1, taken, clock)).toEqual({ blue: taken * worth, red: 0 });
		// Its own 250, and the plates it has left at what they are worth then.
		for (const off of [0, 1, 2, 3, 4])
			expect(fell(1, off, minute, second).gold).toEqual({
				blue: 250 + (5 - off) * worth,
				red: 0,
			});
	});

	it.each(WORTH)(
		"at %s one of an inner or an inhibitor's tower pays 120",
		(clock) => {
			const { minute, second } = moment(clock);
			for (const tier of [2, 3] as const) {
				expect(sieged(tier, 2, clock).blue).toBe(240);
				expect(fell(tier, 0, minute, second).gold.blue).toBe(725);
				expect(fell(tier, 3, minute, second).gold.blue).toBe(125 + 240);
			}
		},
	);

	it("the state, the facts and the five players get the same gold of it", () => {
		const start = createMatch(matchSetup());
		const { slots } = start.context;
		for (const [clock, worth] of WORTH) {
			const { minute, second } = moment(clock);
			const event = { ...fell(1, 2, minute, second), game: 1, minute };
			const after = applyEvents({ ...start, minute }, [event]);
			const gold = after.blue.gold - start.blue.gold;
			expect(gold).toBe(250 + 3 * worth);
			expect(event.gold.blue).toBe(gold);
			const paid = after.blue.paid.map((g, i) => g - (start.blue.paid[i] ?? 0));
			expect(paid.reduce((a, b) => a + b, 0)).toBe(gold);
			expect(paidByRole(event, slots, economy).blue).toEqual(paid);
		}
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
						const at = gameSecond(e.minute, e.second);
						const own = e.kind === "tower" ? (tier === 1 ? 250 : 125) : 0;
						expect(e.gold[e.side] - (e.firstTower ?? 0)).toBe(
							own + plates * plateWorth(tier ?? 0, at),
						);
					}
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
