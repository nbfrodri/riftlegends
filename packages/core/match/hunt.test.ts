import { ROLES, type Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { createRng } from "../rng/streams";
import { lazy } from "../test/lazy";
import { chaseOf, HUNT_CONTEST, huntChance } from "./contests/hunt";
import { defended, outnumbered } from "./fixtures/defended";
import { sampleGames } from "./fixtures/sample-games";
import { matchSetup } from "./fixtures/setup";
import { gameSecond } from "./player-state";
import { applyEvents, createMatch, type MatchState, other } from "./state";

// Plan 45, E2 (#1396): hunts (`kill`), single pick-offs from 14:00.

const sample = sampleGames(200);
const { games } = sample;
const hunts = lazy(() =>
	games().flatMap(({ events }) => events.filter((e) => e.kind === "kill")),
);

it.each(sample.parts)(
	"plays the sample games from seed $from to $to",
	({ from, to, games }) => {
		expect(games()).toHaveLength(to - from);
	},
);

describe("V12 · hunts", () => {
	it("come only from 14:00, with one death, in the victim's zone", () => {
		expect(hunts().length).toBeGreaterThan(100);
		for (const e of hunts()) {
			expect(gameSecond(e.minute, e.second)).toBeGreaterThanOrEqual(14 * 60);
			expect(e.kills).toHaveLength(1);
			expect(e.causes.some((c) => c.points !== 0)).toBe(true);
			expect(e.zone.startsWith("lane-") || e.zone.startsWith("jungle-")).toBe(
				true,
			);
		}
	});

	it("are scored by a player who was up on a player who was up", () => {
		for (let seed = 0; seed < 60; seed++) {
			const { events } = games()[seed] as ReturnType<typeof games>[number];
			let state = createMatch(matchSetup({ seed }));
			for (const e of events) {
				if (e.kind === "kill") {
					const at = gameSecond(e.minute, e.second);
					const [k] = e.kills;
					if (!k) throw new Error("a hunt has its kill");
					const slot = state.context.slots;
					const killer = slot.get(k.killer);
					const victim = slot.get(k.victim);
					if (!killer || !victim) throw new Error("known players");
					expect(killer.side).toBe(e.side);
					expect(victim.side).toBe(other(e.side));
					for (const { side, index } of [killer, victim]) {
						const role = ROLES[index];
						if (!role) throw new Error("a role");
						expect(state[side].players[role].respawnAt).toBeLessThanOrEqual(at);
					}
				}
				state = applyEvents({ ...state, minute: e.minute }, [e]);
			}
		}
	});

	it("leave the conversion window as it was (user, 11-12)", () => {
		let hunts = 0;
		for (let seed = 0; seed < 60; seed++) {
			const { events } = games()[seed] as ReturnType<typeof games>[number];
			let state = createMatch(matchSetup({ seed }));
			for (const e of events) {
				const before = state.window;
				state = applyEvents({ ...state, minute: e.minute }, [e]);
				if (e.kind !== "kill") continue;
				hunts++;
				expect(state.window).toBe(before);
			}
		}
		expect(hunts).toBeGreaterThan(0);
	});

	it("never happen with every rival down", () => {
		const state = createMatch(matchSetup({ seed: 3 }));
		const down = (side: Side): MatchState["blue"]["players"] =>
			Object.fromEntries(
				ROLES.map((role) => [
					role,
					{ ...state[side].players[role], respawnAt: 99_999 },
				]),
			) as MatchState["blue"]["players"];
		const late = {
			...state,
			minute: 20,
			red: { ...state.red, players: down("red") },
		};
		for (let seed = 0; seed < 200; seed++) {
			const events = HUNT_CONTEST.resolve(
				{ ...late, context: { ...late.context, seed } },
				createRng(seed),
				30,
			);
			for (const e of events) expect(e.side).toBe("red");
		}
	});
});

describe("V17 · who is hunted", () => {
	const late = lazy(() => ({
		...createMatch(matchSetup({ seed: 9 })),
		minute: 20,
	}));
	const withSide = (
		state: MatchState,
		side: Side,
		change: Partial<MatchState["context"]["blue"]>,
	): MatchState => ({
		...state,
		context: {
			...state.context,
			[side]: { ...state.context[side], ...change },
		},
	});
	const hunted = (state: MatchState, side: Side) => {
		let count = 0;
		// Vision moves few hunts, about 1 in 300: fewer seeds can end in a tie.
		for (let seed = 0; seed < 20_000; seed++) {
			for (const e of HUNT_CONTEST.resolve(state, createRng(seed), 30))
				if (e.side === other(side)) count++;
		}
		return count;
	};
	const all = (value: number) =>
		Object.fromEntries(ROLES.map((role) => [role, value])) as Record<
			(typeof ROLES)[number],
			number
		>;

	it("a side with more vision and anticipation is hunted less", () => {
		const base = hunted(late(), "blue");
		expect(
			hunted(withSide(late(), "blue", { vision: all(90) }), "blue"),
		).toBeLessThan(base);
		expect(
			hunted(withSide(late(), "blue", { anticipation: all(90) }), "blue"),
		).toBeLessThan(base);
	});

	it("an aggressive side hunts more, and makes hunts more likely", () => {
		const base = hunted(late(), "red");
		const bold = withSide(late(), "blue", { aggression: 90 });
		expect(hunted(bold, "red")).toBeGreaterThan(base);
		expect(huntChance(bold)).toBeGreaterThan(huntChance(late()));
	});
});

describe("the chase of the players left (#1926)", () => {
	const roles = (count: number) => ROLES.slice(0, count);
	const chance = (blue: number, red: number) =>
		chaseOf({ blue: roles(blue), red: roles(red) });

	it.each([
		[5, 5, undefined],
		[5, 4, undefined],
		[1, 1, undefined],
		[5, 3, 1700],
		[3, 1, 1700],
		[5, 2, 4700],
		[5, 1, 3100],
		[4, 1, 3100],
	])("%i against %i adds %s to the chance of a hunt", (more, fewer, adds) => {
		expect(chance(more, fewer)).toEqual(adds && { side: "blue", chance: adds });
		expect(chance(fewer, more)).toEqual(adds && { side: "red", chance: adds });
	});

	/** A second past every hunt of these tests. */
	const LONG = 99_999;
	const late = lazy(() => ({
		...createMatch(matchSetup({ seed: 5 })),
		minute: 25,
	}));
	const huntsOf = (state: MatchState) =>
		Array.from({ length: 2000 }, (_, seed) =>
			HUNT_CONTEST.resolve(state, createRng(seed), 30),
		).flat();
	const chased = (events: ReturnType<typeof huntsOf>) =>
		events.filter((e) => e.causes.some((c) => c.key === "chase"));

	it("a team with two or more up over its rival hunts more, and the rest of the time as before", () => {
		const even = huntsOf(late()).length;
		expect(huntsOf(defended(late(), 4, LONG)).length).toBe(even);
		const two = huntsOf(defended(late(), 3, LONG)).length;
		expect(two).toBeGreaterThan(even);
		expect(huntsOf(defended(late(), 2, LONG)).length).toBeGreaterThan(two);
	});

	it("says so in the breakdown with a cause of no points, only for the team with more players up", () => {
		expect(chased(huntsOf(late()))).toEqual([]);
		for (const [side, state] of [
			["blue", defended(late(), 3, LONG)],
			["red", outnumbered(late(), 2, LONG)],
		] as const) {
			const events = huntsOf(state);
			const own = events.filter((e) => e.side === side);
			expect(own.length).toBeGreaterThan(100);
			expect(chased(events)).toEqual(own);
			for (const e of own)
				expect(e.causes.at(-1)).toEqual({ key: "chase", points: 0 });
		}
	});

	// A player still in the exchange before is on his feet, so the line would be
	// false. The chance still counts him out, a known limit left for #1983.
	it("does not say so when the rival's missing players are only busy", () => {
		const { red, ...rest } = late();
		const busy = (count: number): MatchState => ({
			...rest,
			red: {
				...red,
				players: Object.fromEntries(
					ROLES.map((role, i) => [
						role,
						{
							...red.players[role],
							busyUntil: i < count ? LONG : 0,
						},
					]),
				) as typeof red.players,
			},
		});
		const events = huntsOf(busy(3));
		expect(events.length).toBeGreaterThan(huntsOf(late()).length);
		expect(chased(events)).toEqual([]);
	});
});
