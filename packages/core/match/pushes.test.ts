import { ROLES } from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { rules as content } from "../content/data";
import { idiv, min } from "../math/int";
import { lazy } from "../test/lazy";
import {
	ANOTHER_INHIBITOR,
	basePushChance,
	pushChance,
	STRUCTURE_CONTESTS,
	takeChance,
} from "./contests/structures";
import { defended, outnumbered } from "./fixtures/defended";
import { matchSetup } from "./fixtures/setup";
import { playMinute } from "./loop";
import { createMatch, type MatchState } from "./state";

// Plan 38, E4, E5 and C2 (#1115): the pushes of the minute start when the
// outer towers lose their plating, go for what is weakest and still close
// the game only through the old valve.

const base = lazy(() => createMatch(matchSetup()));
const [push] = STRUCTURE_CONTESTS;
if (!push) throw new Error("The structure contests have no push");

/** Seconds of the game at `minute`:`second` on the clock. */
const at = (minute: number, second = 0) => minute * 60 + second;

describe("E4 · pushes start at 15:00", () => {
	it("is due from the 16th minute of the game, not before", () => {
		expect(push.due({ ...base(), minute: 15 })).toBe(false);
		expect(push.due({ ...base(), minute: 16 })).toBe(true);
	});

	it("takes no structure before then, whatever the seed (property)", () => {
		fc.assert(
			fc.property(fc.integer({ min: 1, max: 5000 }), (seed) => {
				const state = createMatch(matchSetup({ seed }));
				const { events } = playMinute(
					{ ...state, minute: 14 },
					STRUCTURE_CONTESTS,
				);
				expect(events).toEqual([]);
			}),
			{ numRuns: 60 },
		);
	});

	it("takes structures from the minute 16", () => {
		let taken = 0;
		for (let seed = 1; seed <= 80; seed++) {
			const state = createMatch(matchSetup({ seed }));
			const { events } = playMinute(
				{ ...state, minute: 15 },
				STRUCTURE_CONTESTS,
			);
			taken += events.length;
		}
		expect(taken).toBeGreaterThan(0);
	});
});

/** Red's base open, with its nexus towers back or down as `nexusTowers` says. */
const withBase = (nexusTowers: readonly [number, number]): MatchState => ({
	...base(),
	minute: 30,
	red: {
		...base().red,
		towers: { top: 3, mid: 3, bot: 3 },
		inhibitors: { top: at(40, 0), mid: 0, bot: 0 },
		nexusTowers,
	},
});

describe("E5 · the chance of a push goes down with the health of the tower", () => {
	const chance = (state: MatchState, tier: 1 | 2 | 3 | 4, second = at(20, 0)) =>
		pushChance(state, "blue", { kind: "tower", tier }, second);

	it("the outer tower falls less than the inner one, and the inhibitor tower more", () => {
		const state = { ...base(), minute: 20 };
		expect(chance(state, 1)).toBeLessThan(chance(state, 2));
		expect(chance(state, 3)).toBeGreaterThan(chance(state, 2));
		expect(chance(state, 4)).toBeGreaterThan(chance(state, 3));
	});

	it("the inner tower is the reference: it falls at the take chance of the side", () => {
		const state = { ...base(), minute: 20 };
		expect(chance(state, 2)).toBe(takeChance(state, "blue"));
	});

	it("the outer tower is easier to take as its plating decays, until 15:00", () => {
		const state = { ...base(), minute: 16 };
		expect(chance(state, 1, at(12, 0))).toBeLessThan(
			chance(state, 1, at(14, 0)),
		);
		expect(chance(state, 1, at(15, 0))).toBe(chance(state, 1, at(30, 0)));
	});

	it("a rebuilt nexus tower falls more than a whole one", () => {
		const whole = chance(withBase([0, 0]), 4, at(30, 0));
		const rebuilt = chance(withBase([at(25, 0), 0]), 4, at(30, 0));
		expect(rebuilt).toBeGreaterThan(whole);
	});

	it("never goes over 10,000, however many buffs the side has (property)", () => {
		fc.assert(
			fc.property(
				fc.constantFrom(1, 2, 3, 4) as fc.Arbitrary<1 | 2 | 3 | 4>,
				fc.integer({ min: at(16), max: at(60) }),
				(tier, second) => {
					const buffed: MatchState = {
						...withBase([at(25, 0), at(25, 0)]),
						blue: {
							...base().blue,
							grubs: 3,
							buffs: { herald: 99, baron: 99, elder: 99 },
						},
					};
					const value = pushChance(
						buffed,
						"blue",
						{ kind: "tower", tier },
						second,
					);
					expect(value).toBeLessThanOrEqual(10_000);
					expect(value).toBeGreaterThan(0);
				},
			),
		);
		const buffed: MatchState = {
			...withBase([at(25, 0), at(25, 0)]),
			blue: { ...base().blue, buffs: { herald: 99, baron: 99, elder: 99 } },
		};
		expect(
			pushChance(buffed, "blue", { kind: "tower", tier: 4 }, at(30, 0)),
		).toBe(10_000);
	});
});

describe("C2 · a push takes the nexus only through the valve", () => {
	const chance = (minute: number) =>
		pushChance(
			{ ...withBase([0, 0]), minute },
			"blue",
			{ kind: "nexus" },
			at(minute, 0),
		);

	it("is a small share of the take chance at minute 30 and grows after it", () => {
		const state = { ...withBase([0, 0]), minute: 30 };
		expect(chance(30)).toBe(takeChance(state, "blue") / 50);
		expect(chance(31)).toBeGreaterThan(chance(30));
		// The ramp is the same every minute.
		expect(chance(32) - chance(31)).toBe(chance(31) - chance(30));
	});
});

describe("E8 · a push takes the first inhibitor only when it nearly closes (#1115, #1133)", () => {
	const { closeWithUp, nexusFrom } = content.conversion;
	/** Red's three towers are down in every lane and its inhibitors stand. */
	const open = (
		seed: number,
		alive: number,
		minute: number,
		blueDown = 0,
	): MatchState => {
		const state = createMatch(matchSetup({ seed }));
		const sieged = defended(
			{
				...state,
				minute,
				red: {
					...state.red,
					towers: { top: 3, mid: 3, bot: 3 },
					inhibitors: { top: 0, mid: 0, bot: 0 },
				},
			},
			alive,
			at(minute + 1, 0),
		);
		return outnumbered(sieged, blueDown, at(minute + 1, 0));
	};
	/** Inhibitors blue takes from red in the push of the minute after `minute`, over many seeds. */
	const inhibitors = (alive: number, minute = 30, blueDown = 0) => {
		let taken = 0;
		for (let seed = 1; seed <= 150; seed++) {
			const { events } = playMinute(
				open(seed, alive, minute, blueDown),
				STRUCTURE_CONTESTS,
			);
			taken += events.filter(
				(e) => e.kind === "inhibitor" && e.side === "blue",
			).length;
		}
		return taken;
	};

	it("takes it against as many defenders as it closes with", () => {
		expect(inhibitors(closeWithUp)).toBeGreaterThan(0);
		expect(inhibitors(closeWithUp, 30, 1)).toBeGreaterThan(0);
	});

	it("takes it against one more only with a lead of two players: five against three", () => {
		expect(inhibitors(closeWithUp + 1)).toBeGreaterThan(0);
		expect(inhibitors(closeWithUp + 1, 30, 1)).toBe(0);
	});

	it("leaves it against two more", () => {
		expect(inhibitors(closeWithUp + 2)).toBe(0);
	});

	it("takes the next one once one is down, but not against five defenders (D1, plan 39)", () => {
		const second = (alive: number) => {
			let taken = 0;
			for (let seed = 1; seed <= 150; seed++) {
				const state = open(seed, alive, 30);
				const { events } = playMinute(
					{
						...state,
						red: {
							...state.red,
							inhibitors: { ...state.red.inhibitors, top: at(45, 0) },
						},
					},
					STRUCTURE_CONTESTS,
				);
				taken += events.filter(
					(e) => e.kind === "inhibitor" && e.side === "blue",
				).length;
			}
			return taken;
		};
		// D (plan 39 §9): only as the first one falls, five against three at most.
		expect(second(closeWithUp)).toBeGreaterThan(0);
		expect(second(closeWithUp + 2)).toBe(0);
		expect(second(ROLES.length)).toBe(0);
	});

	it("takes none before the nexus can fall", () => {
		expect(inhibitors(0, nexusFrom - 2)).toBe(0);
		expect(inhibitors(0, nexusFrom - 1)).toBeGreaterThan(0);
	});
});

// Plan 39, D1 (#1192), replaces E9: an inhibitor down puts super minions at
// the walls of the base, but the defenders up clear them. A push takes the
// base at its usual chance times the share of the defenders who are down.
describe("D1 · the defenders up hold the super minions of an open base (#1192)", () => {
	const fell = at(60, 0);
	/** Red with all its towers down, its nexus towers standing and `down` inhibitors down. */
	const sieged = (
		seed: number,
		down: number,
		minute: number,
		alive: number = ROLES.length,
	): MatchState => {
		const state = createMatch(matchSetup({ seed }));
		return defended(
			{
				...state,
				minute,
				red: {
					...state.red,
					towers: { top: 3, mid: 3, bot: 3 },
					inhibitors: {
						top: down > 0 ? fell : 0,
						mid: down > 1 ? fell : 0,
						bot: down > 2 ? fell : 0,
					},
					nexusTowers: [0, 0],
				},
			},
			alive,
			at(minute + 1, 0),
		);
	};
	/** Nexus towers and nexus blue takes from red in the push of `minute`, over many seeds. */
	const baseTakes = (
		down: number,
		minute = 40,
		alive: number = ROLES.length,
	) => {
		let taken = 0;
		for (let seed = 1; seed <= 200; seed++) {
			const { events } = playMinute(
				sieged(seed, down, minute, alive),
				STRUCTURE_CONTESTS,
			);
			taken += events.filter(
				(e) =>
					e.side === "blue" &&
					(e.kind === "nexus" || (e.kind === "tower" && e.tier === 4)),
			).length;
		}
		return taken;
	};
	const BASE = [{ kind: "tower", tier: 4 }, { kind: "nexus" }] as const;

	it("scales the chance against the base by the share of defenders down (property)", () => {
		fc.assert(
			fc.property(
				fc.integer({ min: 1, max: 5000 }),
				fc.integer({ min: 0, max: ROLES.length }),
				fc.integer({ min: 1, max: 3 }),
				fc.constantFrom(...BASE),
				(seed, alive, down, next) => {
					const state = sieged(seed, down, 40, alive);
					const second = at(40, 30);
					const usual = pushChance(state, "blue", next, second);
					expect(basePushChance(state, "blue", state.red, next, second)).toBe(
						idiv(usual * (ROLES.length - alive), ROLES.length),
					);
				},
			),
			{ numRuns: 80 },
		);
	});

	// D (plan 39 §9, #1192): another inhibitor falls to a push only as the
	// first one would (E8), at the share of defenders down, and never faster
	// than the pro rate after the first one: 0.32 a minute over the two other
	// lanes, 1,600 per 10,000 a push.
	it("takes another inhibitor only as the first, at most at the pro rate (D)", () => {
		const { closeWithUp } = content.conversion;
		const second = at(40, 30);
		const inhibitor = { kind: "inhibitor" } as const;
		for (let seed = 1; seed <= 40; seed++) {
			for (let alive = 0; alive <= ROLES.length; alive++) {
				const state = sieged(seed, 1, 40, alive);
				const chance = basePushChance(
					state,
					"blue",
					state.red,
					inhibitor,
					second,
				);
				const usual = pushChance(state, "blue", inhibitor, second);
				const share = idiv(usual * (ROLES.length - alive), ROLES.length);
				expect(chance).toBe(
					alive <= closeWithUp + 1 ? min(share, ANOTHER_INHIBITOR) : 0,
				);
			}
			const four = outnumbered(
				sieged(seed, 1, 40, closeWithUp + 1),
				1,
				at(41, 0),
			);
			expect(basePushChance(four, "blue", four.red, inhibitor, second)).toBe(0);
		}
		expect(ANOTHER_INHIBITOR).toBe(1600);
	});

	it("takes nothing of the base against five defenders, and some against fewer", () => {
		for (const down of [1, 2, 3]) {
			expect(baseTakes(down)).toBe(0);
			expect(baseTakes(down, 40, 2)).toBeGreaterThan(0);
		}
	});

	it("leaves the first inhibitor and the towers of the lanes as they were (D2)", () => {
		const state = sieged(7, 0, 40, 3);
		const second = at(40, 30);
		for (const next of [
			{ kind: "inhibitor" },
			{ kind: "tower", tier: 3 },
		] as const) {
			expect(basePushChance(state, "blue", state.red, next, second)).toBe(
				pushChance(state, "blue", next, second),
			);
		}
	});

	it("does not with the inhibitors up: the base is still closed", () => {
		expect(baseTakes(0, 40, 2)).toBe(0);
	});

	it("not before the nexus can fall", () => {
		const { nexusFrom } = content.conversion;
		expect(baseTakes(1, nexusFrom - 2, 0)).toBe(0);
		expect(baseTakes(1, nexusFrom - 1, 0)).toBeGreaterThan(0);
	});
});
