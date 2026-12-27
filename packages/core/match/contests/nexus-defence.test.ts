import type { Role } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import pros from "../../content/real/pro-leads.json";
import { createRng } from "../../rng/streams";
import { lazy } from "../../test/lazy";
import { gap } from "../calibration/band-math";
import { CONVERSION_TIME, type ConversionWindow } from "../conversion-window";
import { leveled } from "../fixtures/progress";
import { matchSetup } from "../fixtures/setup";
import { fellInhibitor, fellNexusTower } from "../map-state";
import { gameSecond, killSecond } from "../player-state";
import { createMatch, type MatchState } from "../state";
import type { ContestEvent } from "./contest";
import { stepWindow } from "./conversion";

// #2073: the pros who end the game after a fight kill 0.81 of the defenders on
// the way, most of them as the first nexus tower falls. The simulation walked
// past them.

const created = lazy(() => createMatch(matchSetup()));
const RED: readonly Role[] = ["top", "jungle", "mid", "bot", "support"];
/** The fight ended at 30:10 and the first nexus tower falls 27 s later. */
const ENDED = gameSecond(31, 10);
const TOWER = ENDED + 27;
const WALK: ConversionWindow = {
	side: "blue",
	at: TOWER,
	until: ENDED + CONVERSION_TIME,
	lead: 3,
	started: true,
	through: true,
	closing: true,
};

/** Blue at red's nexus with `up` of red there to defend it, `fell` of whom died on the way. */
const atNexus = (
	up: number,
	{ fell = 0, seed = 1, window = {} as Partial<ConversionWindow> } = {},
): MatchState => {
	const state = created();
	const players = { ...state.red.players };
	RED.forEach((role, i) => {
		const diedAt = i >= up ? ENDED : i < fell ? ENDED + 20 : 0;
		if (diedAt)
			players[role] = { ...players[role], diedAt, respawnAt: diedAt + 50 };
	});
	const red = {
		...state.red,
		players,
		towers: { top: 1, mid: 3, bot: 1 },
		towerSeconds: { top: [900], mid: [910, 1000, TOWER - 12], bot: [920] },
	};
	return {
		...state,
		context: { ...state.context, seed },
		minute: 31,
		fought: ENDED,
		window: { ...WALK, ...window },
		red: { ...red, ...fellInhibitor(red, "mid", TOWER - 9, TOWER + 291) },
	};
};
const step = (state: MatchState) => stepWindow(state, createRng(1));
const killsOf = (events: readonly ContestEvent[]) =>
	events.filter(({ kind }) => kind === "kill");
const seeds = Array.from({ length: 1500 }, (_, i) => i + 1);
/** The share of the games in which each number of red falls. */
const falls = (up: number, over = {}) => {
	const count = Array.from({ length: 6 }, () => 0);
	for (const seed of seeds) {
		const [event] = killsOf(step(atNexus(up, { seed, ...over })).events);
		const deaths = event?.kills.length ?? 0;
		count[deaths] = (count[deaths] ?? 0) + 1;
	}
	return count.map((n) => n / seeds.length);
};

describe("the defenders killed by the winner who ends the game (#2073)", () => {
	it("as many as with the pros, by how many were there as the first nexus tower fell", () => {
		for (const [i, deaths] of pros.closingDefenders.entries()) {
			const all = deaths.reduce((sum, n) => sum + n, 0);
			const found = falls(i + 1);
			for (const [n, times] of deaths.entries())
				expect(gap(found[n] ?? 0, times / all), `${i + 1} up`).toBeLessThan(
					0.05,
				);
		}
	});

	it("those already killed on the way count among them", () => {
		const [none = 0, one = 0, both = 0] = pros.closingDefenders[1] ?? [];
		const found = falls(2, { fell: 1 });
		expect(gap(found[1] ?? 0, both / (none + one + both))).toBeLessThan(0.05);
		expect(found[2]).toBe(0);
	});

	it("is one play of the winner at the base, paid and told as any other, before its tower", () => {
		const { kill, assist } = created().context.rules.economy;
		const blue = Object.values(created().context.blue.players);
		for (const seed of seeds.slice(0, 200)) {
			const state = atNexus(3, { seed });
			const { events, window } = step(state);
			const [event] = killsOf(events);
			expect(events.at(-1)).toMatchObject({ kind: "tower", tier: 4 });
			if (!event) continue;
			expect(events[0]).toBe(event);
			expect(event).toMatchObject({
				side: "blue",
				zone: "base-red",
				second: TOWER - gameSecond(31, 0),
				gold: { blue: event.kills.length * (kill + assist), red: 0 },
			});
			expect(event.causes).toContainEqual({ key: "nexusDefence", points: 0 });
			const { players } = state.context.red;
			const dead = event.kills.map(({ victim }) => victim);
			expect(new Set(dead).size).toBe(dead.length);
			for (const victim of dead)
				expect([players.top, players.jungle, players.mid]).toContain(victim);
			for (const { killer } of event.kills) expect(blue).toContain(killer);
			const told = { ...event, game: 1, minute: 31 };
			const times = event.kills.map((each) => killSecond(told, each));
			expect(times[0]).toBe(TOWER);
			expect([...times].sort((a, b) => a - b)).toEqual(times);
			expect(window).toMatchObject({ at: TOWER + 4, defended: true });
		}
	});

	it("waits for its players to be out of a kill they are still in, not dead", () => {
		const state = atNexus(3);
		const busy = (over: object) => {
			const { players } = state.blue;
			const all = Object.fromEntries(
				RED.map((role, i) => [
					role,
					{ ...players[role], busyUntil: TOWER + 2 + i, ...over },
				]),
			) as typeof players;
			return { ...state, blue: { ...state.blue, players: all } };
		};
		const waiting = step(busy({}));
		expect(waiting.events).toEqual([]);
		expect(waiting.window).toEqual({ ...state.window, at: TOWER + 2 });
		const { window } = waiting;
		const after = step({ ...busy({}), window });
		expect(after.events.at(-1)).toMatchObject({ kind: "tower", tier: 4 });
		// Dead, nobody is left to end it.
		const dead = { diedAt: TOWER - 5, respawnAt: TOWER + 40 };
		expect(step(busy(dead))).toEqual({ events: [], window: null });
	});

	it("are those who were there as the first nexus tower fell, even if a push took it before", () => {
		/** Red's first tower fell 6 s before, and its top came back in between. */
		const pushed = (seed: number, back: boolean) => {
			const state = atNexus(2, { seed });
			const { players } = state.red;
			const top = { diedAt: ENDED - 40, respawnAt: TOWER - (back ? 3 : 20) };
			return {
				...state,
				red: {
					...fellNexusTower(state.red, TOWER - 6, TOWER + 174),
					players: { ...players, top: { ...players.top, ...top } },
				},
			};
		};
		const dead = (back: boolean) =>
			seeds.map((seed) => killsOf(step(pushed(seed, back)).events)[0]?.kills);
		const count = (all: ReturnType<typeof dead>) =>
			all.map((kills) => kills?.length ?? 0);
		// One was there at the tower, so one falls at most: the pros' share of it.
		const late = count(dead(true));
		const [none = 0, one = 0] = pros.closingDefenders[0] ?? [];
		expect(new Set(late)).toEqual(new Set([0, 1]));
		const share = late.filter((n) => n === 1).length / seeds.length;
		expect(gap(share, one / (none + one))).toBeLessThan(0.05);
		expect(new Set(count(dead(false)))).toEqual(new Set([0, 1, 2]));
	});

	it("tells once what the attackers spend, though the tower falls at the same second", () => {
		let both = 0;
		for (const seed of seeds.slice(0, 200)) {
			const { events } = step(leveled(atNexus(3, { seed }), 16));
			if (events.length < 2) continue;
			both++;
			const told = events.filter(({ spent }) => spent);
			expect(told).toHaveLength(1);
			expect(told[0]?.spent?.blue.length).toBeGreaterThan(0);
		}
		expect(both).toBeGreaterThan(50);
	});

	it("only once, only with a defender up and only by who came from a fight with the base shut", () => {
		for (const seed of seeds.slice(0, 200)) {
			const again = atNexus(3, { seed, window: { defended: true } });
			expect(killsOf(step(again).events)).toEqual([]);
			expect(killsOf(step(atNexus(0, { seed })).events)).toEqual([]);
			const siege = atNexus(3, { seed });
			const { closing: _, ...window } = WALK;
			expect(killsOf(step({ ...siege, window }).events)).toEqual([]);
			// Not at the lane's towers: the base is still shut.
			const { inhibitors } = created().red;
			const shut = { ...siege, red: { ...siege.red, inhibitors } };
			expect(killsOf(step(shut).events)).toEqual([]);
		}
	});
});
