import { ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { rules as content } from "../content/data";
import plays from "../content/real/pro-plays.json";
import { SCALE } from "../math";
import { int } from "../rng/helpers";
import { createRng, rngState } from "../rng/streams";
import { lazy } from "../test/lazy";
import { stepWindow } from "./contests/conversion";
import { NEXUS_LINE, reach } from "./contests/reach";
import { firstInhibitorChance, NEXT_TAKEN } from "./contests/siege-chances";
import { structureEvent } from "./contests/structure-fall";
import type { ConversionWindow } from "./conversion-window";
import { withBaron } from "./fixtures/baron";
import { fictionalMatchContent } from "./fixtures/content";
import { defended, outnumbered } from "./fixtures/defended";
import { matchSetup } from "./fixtures/setup";
import { gameSecond } from "./player-state";
import { createMatch, type MatchState } from "./state";
import { effectiveHealth, siegeSeconds, structureSeconds } from "./turrets";

// Plan 38 (#1115): a siege has to finish before the rival is level again (E3),
// goes only to the nexus towers when the window can close (E6) and to an
// inhibitor when it nearly can (E8), closes against one defender more with the
// baron's buff only five against three (C1, #1133), and every tower pays the
// same gold (G1).

const base = lazy(() => createMatch(matchSetup()));
const { rules } = fictionalMatchContent;
const { closeWithUp, cost } = content.conversion;
const at = (minute: number, second: number) => gameSecond(minute, second);

/** Second of the game each objective is up: never, so the window goes for structures. */
const NEVER = {
	grub: 99_999,
	dragon: 99_999,
	herald: 99_999,
	baron: 99_999,
	elder: 99_999,
};

const window = (
	minute: number,
	second: number,
	length: number,
): ConversionWindow => ({
	side: "blue",
	at: at(minute, second),
	until: at(minute, second) + length,
	lead: 5,
	started: true,
});

describe("E3 · a siege that does not finish before the rival is level is not started", () => {
	const start = at(30, 5);
	const needed = siegeSeconds(cost.tower, effectiveHealth(1, start), start);
	const state = (length: number): MatchState => {
		const open = window(30, 5, length);
		return defended(
			{ ...base(), minute: 30, objectives: NEVER, window: open },
			0,
			open.until,
		);
	};

	it("takes the tower when it ends before the rival is level", () => {
		const { events } = stepWindow(state(needed + 1), createRng(1));
		expect(events[0]).toMatchObject({ kind: "tower", tier: 1, side: "blue" });
	});

	it("does not start when it ends exactly when the rival is level", () => {
		expect(stepWindow(state(needed), createRng(1))).toEqual({
			events: [],
			window: null,
		});
	});

	it("does not start when the window is shorter", () => {
		expect(stepWindow(state(needed - 1), createRng(1))).toEqual({
			events: [],
			window: null,
		});
	});

	it("an unstarted siege leaves the stream of the contest untouched (E7)", () => {
		const rng = createRng(7);
		stepWindow(state(needed), rng);
		expect(rngState(rng)).toEqual(rngState(createRng(7)));
	});

	it("a siege that starts draws as before: the draw kept apart, then the contest (E7)", () => {
		const rng = createRng(7);
		stepWindow(state(needed + 1), rng);
		const same = createRng(7);
		same.next();
		int(same, 0, 9999);
		expect(rngState(rng)).toEqual(rngState(same));
	});

	it("the next attempt starts when this siege ends", () => {
		const length = needed + 1000;
		for (let seed = 1; seed <= 30; seed++) {
			const next = stepWindow(state(length), createRng(seed));
			if (next.events.length === 0) continue;
			expect(next.window?.at).toBe(start + needed);
			return;
		}
		throw new Error("The siege never won");
	});
});

describe("E6 · the window goes to the nexus towers only if it can close", () => {
	/** Red's base is open at minute 30: every tower down, an inhibitor down, both nexus towers up. */
	const open = (
		alive: number,
		buffs?: Partial<MatchState["blue"]["buffs"]>,
	) => {
		const until = at(30, 5) + 400;
		const state = base();
		return defended(
			{
				...state,
				minute: 30,
				objectives: NEVER,
				window: window(30, 5, 400),
				blue: {
					...state.blue,
					buffs: { herald: 0, baron: 0, elder: 0, ...buffs },
				},
				red: {
					...state.red,
					towers: { top: 3, mid: 3, bot: 3 },
					inhibitors: { top: at(40, 0), mid: at(40, 0), bot: at(40, 0) },
					nexusTowers: [0, 0],
				},
			},
			alive,
			until,
		);
	};
	const taken = (state: MatchState) =>
		Array.from({ length: 60 }, (_, i) => stepWindow(state, createRng(i + 1)))
			.flatMap(({ events }) => events)
			.map((e) => `${e.kind}${e.tier ?? ""}`);

	it("takes them with as few defenders up as the window closes with", () => {
		expect(taken(open(closeWithUp))).toContain("tower4");
	});

	it("leaves them with one defender more: the window would not close", () => {
		expect(taken(open(closeWithUp + 1))).toEqual([]);
	});

	it("still takes the rest of the structures with the defenders up", () => {
		const state = open(closeWithUp + 1);
		// An outer tower: the inner ones wait for the side's own draw (#1478).
		const lane = {
			...state,
			red: { ...state.red, towers: { top: 0, mid: 3, bot: 3 } },
		};
		expect(taken(lane)).toContain("tower1");
		const inhibitor = {
			...state,
			red: {
				...state.red,
				towers: { top: 3, mid: 3, bot: 3 },
				inhibitors: { top: 0, mid: 0, bot: 0 },
			},
		};
		// The first inhibitor waits for the side's own draw too (#2073).
		const goes = Array.from({ length: 20 }, (_, seed) =>
			taken({ ...inhibitor, context: { ...state.context, seed } }),
		).flat();
		expect(goes).toContain("inhibitor");
	});
});

describe("C1 · the baron lets the window close with one defender more, with five against three (#1133)", () => {
	/** Red's base is open: all towers and both nexus towers down, an inhibitor down. */
	const open = (
		alive: number,
		buffs: Partial<MatchState["blue"]["buffs"]>,
		blueDown = 0,
	) => {
		const state = base();
		const length = 400;
		const start = at(30, 5);
		const sieged = defended(
			{
				...state,
				minute: 30,
				objectives: NEVER,
				window: {
					...window(30, 5, length),
					at: start,
					until: start + length,
				},
				blue: {
					...state.blue,
					buffs: { herald: 0, baron: 0, elder: 0, ...buffs },
				},
				red: {
					...state.red,
					towers: { top: 3, mid: 3, bot: 3 },
					inhibitors: { top: at(45, 0), mid: at(45, 0), bot: at(45, 0) },
					nexusTowers: [at(45, 0), at(45, 0)],
				},
			},
			alive,
			start + length,
		);
		return outnumbered(sieged, blueDown, start + length);
	};
	const kinds = (state: MatchState) =>
		Array.from({ length: 60 }, (_, i) => stepWindow(state, createRng(i + 1)))
			.flatMap(({ events }) => events)
			.map((e) => e.kind);
	/** The buff ends at the start of minute 33: three minutes left at minute 30. */
	const BARON = 33;

	it("without a buff it needs the defenders the rules say", () => {
		expect(kinds(open(closeWithUp, {}))).toContain("nexus");
		expect(kinds(open(closeWithUp + 1, {}))).toEqual([]);
	});

	it("with the baron it closes against one more with all five players up", () => {
		expect(kinds(open(closeWithUp + 1, { baron: BARON }))).toContain("nexus");
		expect(kinds(open(closeWithUp + 2, { baron: BARON }))).toEqual([]);
	});

	it("not with a player down: four against three is no lead", () => {
		expect(kinds(open(closeWithUp + 1, { baron: BARON }, 1))).toEqual([]);
		expect(kinds(open(closeWithUp, { baron: BARON }, 1))).toContain("nexus");
	});

	it("not in the last minute of the buff", () => {
		expect(kinds(open(closeWithUp + 1, { baron: 31 }))).toEqual([]);
	});

	it("the elder does not move the limit", () => {
		expect(kinds(open(closeWithUp + 1, { elder: 32 }))).toEqual([]);
	});
});

describe("G1 · each tower pays the same gold, the rules' (plan 38)", () => {
	const { economy } = rules;
	const fell = (
		tier: 1 | 2 | 3 | 4,
		nexusTowers: readonly [number, number] = [0, 0],
	) =>
		structureEvent(
			{ kind: "tower", tier },
			"top",
			"blue",
			{
				...createMatch(matchSetup()).red,
				towers: { top: tier - 1, mid: 0, bot: 0 },
				towerSeconds: { top: [60, 120].slice(0, tier - 1), mid: [], bot: [] },
				nexusTowers,
			},
			30,
			economy,
			{ side: "blue", second: 10, kills: [], chance: 5000, causes: [] },
		).event.gold.blue;

	it("pays the tower gold of the rules at every level", () => {
		for (const tier of [1, 2, 3, 4] as const) {
			expect(fell(tier)).toBe(economy.tower);
		}
	});

	it("a nexus tower that falls again pays the rebuilt bounty, the first time the level's", () => {
		expect(fell(4, [0, 0])).toBe(economy.tower);
		expect(fell(4, [at(25, 0), 0])).toBe(economy.rebuiltNexusTower);
	});

	it("reads the nexus towers at its second: a rebuilt one a later play of the minute fells still pays the rebuilt bounty (#1597)", () => {
		// The rebuilt first tower falls at 30:40, after this play at 30:10.
		const later = at(30, 40);
		const gold = structureEvent(
			{ kind: "tower", tier: 4 },
			"top",
			"blue",
			{
				...createMatch(matchSetup()).red,
				towers: { top: 3, mid: 0, bot: 0 },
				towerSeconds: { top: [60, 120, 180], mid: [], bot: [] },
				nexusTowers: [later + 180, 0],
				nexusTowerFalls: [
					{ second: later, before: at(25, 0) },
					{ second: 0, before: 0 },
				],
			},
			30,
			economy,
			{ side: "blue", second: 10, kills: [], chance: 5000, causes: [] },
		).event.gold.blue;
		expect(gold).toBe(economy.rebuiltNexusTower);
	});
});

describe("E8 · the window takes the first inhibitor only when it nearly closes (#1115)", () => {
	/** Red's three towers are down in every lane and its inhibitors stand. */
	const open = (alive: number, minute = 30, blueDown = 0) => {
		const state = base();
		const length = 400;
		const start = at(minute, 5);
		const sieged = defended(
			{
				...state,
				minute,
				objectives: NEVER,
				window: {
					...window(minute, 5, length),
					at: start,
					until: start + length,
				},
				red: {
					...state.red,
					towers: { top: 3, mid: 3, bot: 3 },
					inhibitors: { top: 0, mid: 0, bot: 0 },
				},
			},
			alive,
			start + length,
		);
		return outnumbered(sieged, blueDown, start + length);
	};
	/** `state` as the match of `seed` would have it. */
	const seeded = (state: MatchState, seed: number): MatchState => ({
		...state,
		context: { ...state.context, seed },
	});
	/** What it takes in 60 matches: with an inhibitor up it goes in some of the minutes (#2073). */
	const kinds = (state: MatchState) =>
		Array.from({ length: 60 }, (_, i) =>
			stepWindow(seeded(state, i + 1), createRng(i + 1)),
		)
			.flatMap(({ events }) => events)
			.map((e) => e.kind);

	it("takes it against as many defenders as it closes with", () => {
		expect(kinds(open(closeWithUp))).toContain("inhibitor");
		expect(kinds(open(closeWithUp, 30, 1))).toContain("inhibitor");
	});

	it("takes it against one more only with a lead of two players: five against three", () => {
		expect(kinds(open(closeWithUp + 1))).toContain("inhibitor");
		expect(kinds(open(closeWithUp + 1, 30, 1))).toEqual([]);
	});

	it("leaves it against two more, however many players it has up", () => {
		expect(kinds(open(closeWithUp + 2))).toEqual([]);
		expect(kinds(open(ROLES.length))).toEqual([]);
	});

	/** `state` with red's top inhibitor down until 45:00. */
	const topDown = (state: MatchState): MatchState => ({
		...state,
		red: {
			...state.red,
			inhibitors: { ...state.red.inhibitors, top: at(45, 0) },
		},
	});

	const presses = (state: MatchState) =>
		reach(state, "blue", state.window?.at ?? at(30, 5)).pressing;

	/** `state` with blue's baron buff up for two more minutes, past its reset. */
	const buffed = (state: MatchState) => withBaron(state, state.minute + 2);
	/** Whether blue presses in some of the matches: with the buff it does not in all (#1951). */
	const everPresses = (
		state: MatchState,
		side: "blue" | "red",
		second: number,
	) =>
		Array.from({ length: 40 }, (_, seed) =>
			reach(seeded(state, seed), side, second),
		).some(({ pressing }) => pressing);

	it("can press the base in the last minute of Baron without gaining reach to close (#1478)", () => {
		const state = open(ROLES.length);
		const until = (baron: number) =>
			everPresses(withBaron(state, baron), "blue", at(30, 5));
		expect(until(state.minute + 1)).toBe(true);
		expect(until(state.minute)).toBe(false);
	});

	it("presses until the second the three minutes of Baron expire (#1478)", () => {
		const state = open(ROLES.length);
		const taken = at(state.minute - 3, 35);
		const respawn = state.context.rules.objectives.baron.respawn;
		const siege = {
			...state,
			objectives: { ...NEVER, baron: taken + respawn },
			blue: {
				...state.blue,
				buffs: { ...state.blue.buffs, baron: state.minute },
			},
		};
		expect(everPresses(siege, "blue", taken + 179)).toBe(true);
		expect(everPresses(siege, "blue", taken + 180)).toBe(false);
		expect(everPresses(siege, "red", taken + 179)).toBe(false);
	});

	it("presses from 30 s after the second Baron falls, not from its minute (#1478, #1951)", () => {
		const state = open(ROLES.length);
		const taken = at(state.minute, 35);
		const respawn = state.context.rules.objectives.baron.respawn;
		const siege = {
			...state,
			objectives: { ...NEVER, baron: taken + respawn },
			blue: {
				...state.blue,
				buffs: { ...state.blue.buffs, baron: state.minute + 3 },
			},
		};
		expect(everPresses(siege, "blue", taken)).toBe(false);
		expect(everPresses(siege, "blue", taken + 29)).toBe(false);
		expect(everPresses(siege, "blue", taken + 30)).toBe(true);
	});

	it("five against three in Baron's last minute presses the base but does not close (#1478)", () => {
		const state = open(closeWithUp + 1);
		const taken = at(state.minute - 3, 35);
		const respawn = state.context.rules.objectives.baron.respawn;
		const last = {
			...state,
			objectives: { ...NEVER, baron: taken + respawn },
			blue: {
				...state.blue,
				buffs: { ...state.blue.buffs, baron: state.minute },
			},
		};
		const { pressing, closing } = reach(last, "blue", taken + 179);
		expect(pressing).toBe(true);
		expect(closing).toBe(false);
	});

	it("takes the next one with the reach for sure once one is down", () => {
		for (let seed = 1; seed <= 40; seed++) {
			expect(presses(seeded(topDown(open(closeWithUp)), seed))).toBe(true);
			expect(presses(seeded(topDown(buffed(open(ROLES.length))), seed))).toBe(
				true,
			);
		}
		expect(kinds(topDown(buffed(open(ROLES.length))))).toContain("inhibitor");
	});

	// #1474: with the base open the next inhibitors fell in any minute, so
	// they came twice as often as with the pros. Without the reach of a push
	// the pros take one 0.11 times a minute of open base, and not every try
	// takes one (#1848).
	it("without the reach, goes for the next one often enough to take it as the pros do (#1474, #1848)", () => {
		const games = 1000;
		const share =
			Array.from({ length: games }, (_, seed) =>
				presses(seeded(topDown(open(ROLES.length)), seed + 1)),
			).filter(Boolean).length / games;
		const { inhibitors, seconds } = plays.openBase;
		const pro = (inhibitors * 60 * SCALE) / (seconds * NEXT_TAKEN);
		expect((share - pro) ** 2, `${share} against ${pro}`).toBeLessThanOrEqual(
			(16 * pro * (1 - pro)) / games,
		);
	});

	it("without the reach, takes the next one only in the minutes it goes for it (#1474)", () => {
		const goes = Array.from({ length: 30 }, (_, seed) => {
			const state = seeded(topDown(open(ROLES.length)), seed + 1);
			const taken = Array.from({ length: 60 }, (_, i) =>
				stepWindow(state, createRng(i + 1)),
			).flatMap(({ events }) => events);
			expect(taken.some(({ kind }) => kind === "inhibitor")).toBe(
				presses(state),
			);
			return presses(state);
		});
		expect(goes).toContain(true);
		expect(goes).toContain(false);
	});

	it("goes on for sure with an inhibitor down, whatever the lead says", () => {
		const state = buffed(open(ROLES.length));
		const { conversion } = state.context.rules;
		const never = {
			...state,
			context: {
				...state.context,
				rules: {
					...state.context.rules,
					conversion: { ...conversion, commit: conversion.commit.map(() => 0) },
				},
			},
			window: { ...window(30, 5, 400), started: false },
		};
		expect(kinds(never)).toEqual([]);
		expect(kinds(topDown(never))).toContain("inhibitor");
	});

	it("takes none before the nexus can fall, with nobody defending; from then on it may (#1848)", () => {
		const { nexusFrom } = content.conversion;
		expect(kinds(open(0, nexusFrom - 1))).toEqual([]);
		const pressed = Array.from({ length: 40 }, (_, seed) =>
			presses(seeded(open(0, nexusFrom), seed + 1)),
		);
		expect(pressed).toContain(true);
	});

	/** `state` with red's lanes down to `towers`: two down opens a lane, its inner tower fallen. */
	const lanes = (
		state: MatchState,
		towers: MatchState["red"]["towers"],
	): MatchState => ({ ...state, red: { ...state.red, towers } });

	// #2073: with the numbers the pros take their first inhibitor 0.10 times a
	// minute with one lane open, 0.27 with two and 0.48 with three, out of the
	// fights that end the game; the sim went in at once with three.
	it("presses for its first inhibitor in as many minutes as its lanes open give it (#1848, #2073)", () => {
		const seeds = 600;
		const share = (towers: MatchState["red"]["towers"]) =>
			Array.from({ length: seeds }, (_, seed) =>
				presses(seeded(lanes(open(0), towers), seed + 1)),
			).filter(Boolean).length / seeds;
		for (const [open, towers] of [
			[1, { top: 2, mid: 1, bot: 0 }],
			[2, { top: 2, mid: 0, bot: 2 }],
			[3, { top: 2, mid: 2, bot: 2 }],
		] as const) {
			const pro = firstInhibitorChance(open) / 10_000;
			const mine = share(towers);
			expect(
				(mine - pro) ** 2,
				`${open}: ${mine} against ${pro}`,
			).toBeLessThanOrEqual((16 * pro * (1 - pro)) / seeds);
		}
	});
});

// #1848: after a won fight with an outer tower standing, 92 % of the towers
// the pros take first are outer ones; the sim went for the deepest structure.
describe("#1848 · the window takes a standing outer tower before a deeper one", () => {
	const until = at(30, 5) + 400;
	/** One defender more than it closes with: it presses the base, but cannot end. */
	const tooMany = closeWithUp + 1;
	/** Red at minute 30 with its lanes down to `towers`, defended by `alive`, in the match of `seed`. */
	const sieged = (
		towers: MatchState["red"]["towers"],
		seed: number,
		alive = 0,
		inhibitors = { top: 0, mid: 0, bot: 0 },
	): MatchState => {
		const state = base();
		return defended(
			{
				...state,
				context: { ...state.context, seed },
				minute: 30,
				objectives: NEVER,
				window: window(30, 5, 400),
				red: { ...state.red, towers, inhibitors, nexusTowers: [0, 0] },
			},
			alive,
			until,
		);
	};
	/** What blue's window takes, over many draws and matches. */
	const taken = (state: (seed: number) => MatchState) =>
		Array.from({ length: 30 }, (_, seed) =>
			Array.from({ length: 10 }, (_, i) =>
				stepWindow(state(seed + 1), createRng(i + 1)),
			),
		)
			.flat()
			.flatMap(({ events }) => events)
			.map((e) => `${e.kind}${e.tier ?? ""}`);

	it("goes for the outer tower of a closed lane before the base turret of an open one", () => {
		const outer = taken((seed) =>
			sieged({ top: 2, mid: 0, bot: 2 }, seed, tooMany),
		);
		expect(outer).toContain("tower1");
		expect(outer).not.toContain("tower3");
		// With every outer tower down, the same window goes on to the base.
		expect(
			taken((seed) => sieged({ top: 2, mid: 1, bot: 2 }, seed, tooMany)),
		).toContain("tower3");
	});

	it("goes for it before the inhibitor of a lane whose base turret is down", () => {
		const outer = taken((seed) =>
			sieged({ top: 3, mid: 0, bot: 3 }, seed, tooMany),
		);
		expect(outer).toContain("tower1");
		expect(outer).not.toContain("inhibitor");
	});

	it("still closes: with the base open and as few defenders as it closes with, it goes for the nexus towers", () => {
		const closing = taken((seed) =>
			sieged({ top: 3, mid: 0, bot: 3 }, seed, closeWithUp, {
				top: at(40, 0),
				mid: 0,
				bot: 0,
			}),
		);
		expect(closing).toContain("tower4");
		expect(closing).not.toContain("tower1");
	});
});

// #1848: after a fight that killed four or more of the rival from 25:00, the
// pros with a lane open to the base end the game within 60 s in 57 % of them,
// and in 92 % with a base turret down (1,220 fights with every outer tower
// down, in 1,721 games).
describe("#1848 · a window that has time to end the game goes for the end", () => {
	const now = at(30, 5);
	const inhibitorSeconds = structureSeconds(cost.inhibitor, now);
	const nexusSeconds = structureSeconds(cost.nexus, now);
	const towerSeconds = (tier: 1 | 3 | 4) =>
		siegeSeconds(cost.tower, effectiveHealth(tier, now), now);
	/** Seconds from a standing inhibitor to the end. */
	const toEnd = inhibitorSeconds + 2 * towerSeconds(4) + nexusSeconds;
	/** Red with a base turret down in top, an outer tower up in mid and nobody up. */
	const ace = (
		length: number,
		{ alive = 0, baron = false, towers = { top: 3, mid: 0, bot: 3 } } = {},
	): MatchState => {
		const state = base();
		return defended(
			{
				...state,
				minute: 30,
				objectives: baron ? { ...NEVER, baron: 0 } : NEVER,
				window: window(30, 5, length),
				red: { ...state.red, towers, nexusTowers: [0, 0] },
			},
			alive,
			// Past the window: it needs the numbers until the nexus falls (#1951).
			now + length + NEXUS_LINE,
		);
	};
	/**
	 * What the first attempt of the window goes for, a baron it starts too
	 * (#2005), over the matches where the side presses this minute (`firstInhibitorChance`) or, with `pressing`
	 * false, cannot.
	 */
	const firsts = (state: MatchState, pressing = true) => {
		const matches = Array.from({ length: 60 }, (_, seed) => ({
			...state,
			context: { ...state.context, seed },
		})).filter(
			(match) =>
				reach(match, "blue", match.window?.at ?? now).pressing === pressing,
		);
		expect(matches.length).toBeGreaterThan(10);
		return new Set(
			matches.flatMap((match, i) => {
				const { events, window } = stepWindow(match, createRng(i + 1));
				return window?.pit
					? ["baron"]
					: events.map((e) => `${e.kind}${e.tier ?? ""}`);
			}),
		);
	};

	it("goes past a standing outer tower when the nexus falls before the rival is back", () => {
		expect(firsts(ace(toEnd + 1))).toEqual(new Set(["inhibitor"]));
		// The outer tower fits too, but would leave no time for the nexus.
		const both = towerSeconds(1) + 1;
		expect(firsts(ace(both))).toEqual(new Set(["inhibitor"]));
	});

	it("goes past a baron that is up too", () => {
		expect(firsts(ace(toEnd + 1, { baron: true }))).toEqual(
			new Set(["inhibitor"]),
		);
	});

	it("counts the base turret on the way, and keeps to the outer tower without the time for it all", () => {
		const towers = { top: 2, mid: 0, bot: 2 };
		const length = toEnd + towerSeconds(3);
		expect(firsts(ace(length + 1, { towers }))).toEqual(new Set(["tower3"]));
		expect(firsts(ace(length, { towers }))).toEqual(new Set(["tower1"]));
	});

	/** What the first attempt takes at `second` of minute 30 with a baron up, and red's nexus towers back at `nexusTowers`. */
	const withBaronUp = (
		length: number,
		{
			second = 5,
			nexusTowers = [0, 0],
		}: { second?: number; nexusTowers?: MatchState["red"]["nexusTowers"] } = {},
	) => {
		const start = at(30, second);
		const state = ace(length, { baron: true });
		return firsts(
			defended(
				{
					...state,
					window: window(30, second, length),
					red: { ...state.red, nexusTowers },
				},
				0,
				start + length + NEXUS_LINE,
			),
		);
	};

	it("counts each step of the way at its own second: the sieges get shorter at 30:00", () => {
		const second = 59;
		const start = at(30, second);
		let end = start + structureSeconds(cost.inhibitor, start);
		for (let tower = 0; tower < 2; tower++)
			end += siegeSeconds(cost.tower, effectiveHealth(4, end), end);
		end += structureSeconds(cost.nexus, end);
		const length = end - start;
		// At the pace of 29:59 the way would take longer than it does.
		expect(length).toBeLessThan(
			structureSeconds(cost.inhibitor, start) +
				2 * siegeSeconds(cost.tower, effectiveHealth(4, start), start) +
				structureSeconds(cost.nexus, start),
		);
		expect(withBaronUp(length + 1, { second })).toEqual(new Set(["inhibitor"]));
		expect(withBaronUp(length, { second })).toEqual(new Set(["baron"]));
	});

	/**
	 * What the first attempt takes with a baron up, two defenders up and a third
	 * back at second `back`: he leaves five against three, too many to close.
	 */
	const withDefenderBack = (back: number) => {
		const length = toEnd + 1;
		const state = ace(length, { alive: closeWithUp, baron: true });
		const [, , third] = ROLES;
		const { players } = state.red;
		return firsts({
			...state,
			red: {
				...state.red,
				players: {
					...players,
					[third]: { ...players[third], respawnAt: back },
				},
			},
		});
	};

	it("counts each step of the way with the defenders up at its own second (#1869)", () => {
		const nexusAt = now + toEnd - nexusSeconds;
		expect(withDefenderBack(nexusAt + 1)).toEqual(new Set(["inhibitor"]));
		// Back as it gets to the nexus, or before: the way does not end.
		expect(withDefenderBack(nexusAt)).toEqual(new Set(["baron"]));
		expect(withDefenderBack(now + 2)).toEqual(new Set(["baron"]));
	});

	it("counts each nexus tower with its own health: one rebuilt, one that never fell", () => {
		const nexusTowers = [at(25, 0), 0] as const;
		const rebuilt = siegeSeconds(
			cost.tower,
			effectiveHealth(4, now, true),
			now,
		);
		const length = inhibitorSeconds + rebuilt + towerSeconds(4) + nexusSeconds;
		expect(rebuilt).toBeLessThan(towerSeconds(4));
		expect(withBaronUp(length + 1, { nexusTowers })).toEqual(
			new Set(["inhibitor"]),
		);
		expect(withBaronUp(length, { nexusTowers })).toEqual(new Set(["baron"]));
	});

	it("keeps to the outer tower when it does not press the base this minute", () => {
		expect(firsts(ace(400), false)).toEqual(new Set(["tower1"]));
	});

	it("keeps to the outer tower with too many defenders up to end", () => {
		expect(firsts(ace(400, { alive: closeWithUp + 1 }))).toEqual(
			new Set(["tower1"]),
		);
	});
});
