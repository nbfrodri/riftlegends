import { ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { rules as content } from "../content/data";
import { int } from "../rng/helpers";
import { createRng, rngState } from "../rng/streams";
import { lazy } from "../test/lazy";
import { stepWindow } from "./contests/conversion";
import { structureEvent } from "./contests/structures";
import type { ConversionWindow } from "./conversion-window";
import { fictionalMatchContent } from "./fixtures/content";
import { defended, outnumbered } from "./fixtures/defended";
import { matchSetup } from "./fixtures/setup";
import { gameSecond } from "./player-state";
import { createMatch, type MatchState } from "./state";
import { effectiveHealth, siegeSeconds } from "./turrets";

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
				// Its first attempt: a close already started goes on against one
				// defender more (R1, plan 39 §9).
				window: { ...window(30, 5, 400), started: false },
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

	it("takes them with one defender more once the close has started (R1, plan 39 §9)", () => {
		const state = open(closeWithUp + 1);
		const started = {
			...state,
			window: { ...window(30, 5, 400), started: true },
		};
		expect(taken(started)).toContain("tower4");
		expect(taken({ ...open(closeWithUp + 2), window: started.window })).toEqual(
			[],
		);
	});

	it("still takes the rest of the structures with the defenders up", () => {
		const state = open(closeWithUp + 1);
		const lane = {
			...state,
			red: { ...state.red, towers: { top: 1, mid: 3, bot: 3 } },
		};
		expect(taken(lane)).toContain("tower2");
		const inhibitor = {
			...state,
			red: {
				...state.red,
				towers: { top: 3, mid: 3, bot: 3 },
				inhibitors: { top: 0, mid: 0, bot: 0 },
			},
		};
		expect(taken(inhibitor)).toContain("inhibitor");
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
				// Its first attempt, as in E6.
				window: {
					...window(30, 5, length),
					at: start,
					until: start + length,
					started: false,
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
				towers: { top: tier - 1, mid: 0, bot: 0 },
				inhibitors: { top: 0, mid: 0, bot: 0 },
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
	const kinds = (state: MatchState) =>
		Array.from({ length: 60 }, (_, i) => stepWindow(state, createRng(i + 1)))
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

	it("takes the next one only as it took the first, unless the close has started (plan 39 §9)", () => {
		// A window takes a second or third inhibitor under E8's rule or R1's,
		// not against any number of defenders (#1133 changed, #1192).
		const down = (state: MatchState): MatchState => ({
			...state,
			red: {
				...state.red,
				inhibitors: { ...state.red.inhibitors, top: at(45, 0) },
			},
		});
		const first = (state: MatchState): MatchState => ({
			...state,
			window: state.window && { ...state.window, started: false },
		});
		expect(kinds(first(down(open(ROLES.length))))).toEqual([]);
		expect(kinds(first(down(open(closeWithUp + 2))))).toEqual([]);
		expect(kinds(first(down(open(closeWithUp + 1, 30, 1))))).toEqual([]);
		expect(kinds(first(down(open(closeWithUp + 1))))).toContain("inhibitor");
		// Started, R1 closes against one more with five against three: it goes
		// for the nexus towers. Four against three is no lead (E).
		expect(kinds(down(open(ROLES.length)))).toEqual([]);
		expect(kinds(down(open(closeWithUp + 1)))).toContain("tower");
		expect(kinds(down(open(closeWithUp + 1, 30, 1)))).toEqual([]);
	});

	it("goes on for sure with an inhibitor down, whatever the lead says", () => {
		const state = open(closeWithUp + 1);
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
		const down = {
			...never,
			red: {
				...never.red,
				inhibitors: { ...never.red.inhibitors, top: at(45, 0) },
			},
		};
		expect(kinds(never)).toEqual([]);
		expect(kinds(down)).toContain("inhibitor");
	});

	it("takes none before the nexus can fall, with nobody defending", () => {
		const { nexusFrom } = content.conversion;
		expect(kinds(open(0, nexusFrom - 1))).toEqual([]);
		expect(kinds(open(0, nexusFrom))).toContain("inhibitor");
	});
});
