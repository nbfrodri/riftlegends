import type { MatchEvent, Side } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { lazy } from "../test/lazy";
import { edge } from "./contests/edge";
import { OBJECTIVE_CONTESTS, objectiveContests } from "./contests/objectives";
import { takeChance } from "./contests/structures";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { grubChance, TODAY } from "./schedule";
import { createMatch, GRUBS, type MatchState, other } from "./state";

/** A second of minute 20: the take chance reads it for the baron's buff only. */
const NOW = 19 * 60;

const { rules } = fictionalMatchContent;
const games = lazy(() =>
	Array.from({ length: 120 }, (_, seed) =>
		playMatch(matchSetup({ seed }), MATCH_CONTESTS),
	),
);
const grubsOf = (events: readonly MatchEvent[]) =>
	events.filter((e) => e.kind === "grub");

const withGrubs = (
	state: MatchState,
	blue: number,
	red: number,
): MatchState => ({
	...state,
	blue: { ...state.blue, grubs: blue },
	red: { ...state.red, grubs: red },
});

// Builds the shared games inside a test, so Stryker ties their coverage to it (#650); the
// tests below reuse them within the default limit.
it("plays the 120 sample games", () => {
	expect(games()).toHaveLength(120);
}, 60_000);

describe("void grubs (#361)", () => {
	it("are one group: a single contest at the pit, three grubs split 3-0 or 2-1", () => {
		const { first, despawn } = rules.objectives.grub;
		let splits = 0;
		for (const { events, state } of games()) {
			const grubs = grubsOf(events);
			expect(grubs.length).toBeLessThanOrEqual(1);
			expect(state.blue.grubs + state.red.grubs).toBe(grubs.length * GRUBS);
			for (const e of grubs) {
				const count = e.grubs;
				if (!count) throw new Error("a grub event carries its counts");
				expect(count.blue + count.red).toBe(GRUBS);
				expect(count[e.side]).toBeGreaterThanOrEqual(2);
				expect(count[e.side]).toBeGreaterThan(count[other(e.side)]);
				expect(state[e.side].grubs).toBe(count[e.side]);
				const second = (e.minute - 1) * 60 + e.second;
				expect(second).toBeGreaterThanOrEqual(first);
				expect(second).toBeLessThan(despawn);
				expect(e.zone).toBe("baron-pit");
				for (const side of ["blue", "red"] as const) {
					expect(e.gold[side]).toBe(rules.economy.grub.killer * count[side]);
				}
				if (count[other(e.side)] > 0) splits++;
			}
		}
		// A few games leave them untaken, about 1 % in the pros and here (V11, K67).
		const taken = games().filter(({ events }) => grubsOf(events).length === 1);
		expect(taken.length).toBeGreaterThan(games().length * 0.9);
		// A small, documented chance: about 15 % of the groups.
		expect(splits).toBeGreaterThan(0);
		expect(splits).toBeLessThan(games().length / 3);
	});

	it("is contested only while the pit is up and the group is untaken", () => {
		// The calendar of before E1 fights them every minute they are up; E1's
		// draws some of those minutes (plan 45, #1395), never others.
		const grub = objectiveContests(TODAY).find((c) => c.id === 14);
		const drawn = OBJECTIVE_CONTESTS.find((c) => c.id === 14);
		if (!grub || !drawn) throw new Error("no grub contest");
		const start = createMatch(matchSetup());
		const at = (minute: number, blue = 0, red = 0): MatchState => ({
			...withGrubs(start, blue, red),
			minute,
		});
		// Up at 8:00, second 0 of minute 9, and gone at 14:45 (#904).
		expect(grub.due(at(8))).toBe(false);
		expect(grub.due(at(9))).toBe(true);
		expect(grub.due(at(15))).toBe(true);
		expect(grub.due(at(16))).toBe(false);
		// Once the group is taken there is nothing left to contest.
		expect(grub.due(at(9, 3, 0))).toBe(false);
		expect(grub.due(at(9, 1, 2))).toBe(false);
		for (const state of [at(8), at(16), at(9, 3, 0), at(9, 1, 2)])
			expect(drawn.due(state)).toBe(false);
	});

	it("have in their last minute the chance of the 45 s they are up (#1347)", () => {
		const start = createMatch(matchSetup());
		const chance = (minute: number) => grubChance({ ...start, minute });
		expect(chance(8)).toBe(0);
		expect(chance(9)).toBe(5000);
		// Until 14:45: 1 - (1 - 0.5)^(45 / 60), not three quarters of a half.
		expect(chance(15)).toBe(4054);
		expect(chance(16)).toBe(0);
	});

	it("only help the team holding the stacks, and more stacks never hurt", async () => {
		const start = { ...createMatch(matchSetup()), minute: 20 };
		await fc.assert(
			fc.property(
				fc.integer({ min: 0, max: GRUBS }),
				fc.integer({ min: 0, max: GRUBS }),
				fc.integer({ min: 0, max: GRUBS }),
				(a, b, rival) => {
					const [low, high] = a <= b ? [a, b] : [b, a];
					for (const side of ["blue", "red"] as const) {
						const state = (n: number, against = rival) =>
							side === "blue"
								? withGrubs(start, n, against)
								: withGrubs(start, against, n);
						const share = (s: MatchState, who: Side) =>
							who === "blue"
								? edge(s, "siege").blue
								: 10000 - edge(s, "siege").blue;
						// Monotone in own stacks, for the chance to win and to take.
						expect(share(state(high), side)).toBeGreaterThanOrEqual(
							share(state(low), side),
						);
						expect(takeChance(state(high), side, NOW)).toBeGreaterThanOrEqual(
							takeChance(state(low), side, NOW),
						);
						// The rival's stacks do not change what this side takes.
						expect(takeChance(state(low, 0), side, NOW)).toBe(
							takeChance(state(low, GRUBS), side, NOW),
						);
					}
				},
			),
		);
	});

	it("raises the take chance only, with the voidmites at three stacks", () => {
		const start = { ...createMatch(matchSetup()), minute: 20 };
		const chance = (n: number) =>
			takeChance(withGrubs(start, n, 0), "blue", NOW);
		expect(chance(1)).toBeGreaterThan(chance(0));
		expect(chance(2)).toBeGreaterThan(chance(1));
		// The third grub adds the voidmites on top of its own stack.
		expect(chance(3) - chance(2)).toBeGreaterThan(chance(2) - chance(1));
		// It does not move the siege edge: only the push's take chance changes.
		for (const n of [1, 2, 3]) {
			expect(edge(withGrubs(start, n, 0), "siege").blue).toBe(
				edge(withGrubs(start, 0, 0), "siege").blue,
			);
		}
	});
});
