import { ROLES, type Role } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { ChampionKind } from "./champion-kind";
import { damageTaken } from "./damage-taken";

// Plan 42, S7 (#1332): the damage a team takes is the time played and what its
// rival dealt, split by role, kind and deaths.

const kinds = (over: Partial<Record<Role, ChampionKind>> = {}) => ({
	top: null,
	jungle: null,
	mid: null,
	bot: null,
	support: null,
	...over,
});
const even = [0, 0, 0, 0, 0];
const total = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
const deathsArb = fc.array(fc.nat(12), { minLength: 5, maxLength: 5 });

describe("S7 · damage taken", () => {
	it("is 16.69 a second plus 93.2 % of what the rival dealt", () => {
		// 1,800 × 16.69 = 30,042; 80,000 × 0.932 = 74,560.
		expect(total(damageTaken(kinds(), even, 80_000, 1800))).toBe(104_602);
		// A game without fights still has minions, monsters and towers.
		expect(total(damageTaken(kinds(), even, 0, 1800))).toBe(30_042);
	});

	it("follows the pro shares: the jungle and the top take the most", () => {
		const [top = 0, jungle = 0, mid = 0, bot = 0, support = 0] = damageTaken(
			kinds(),
			even,
			80_000,
			1800,
		);
		expect(jungle).toBeGreaterThan(top);
		expect(top).toBeGreaterThan(mid);
		expect(mid).toBeGreaterThan(bot);
		expect(bot).toBeGreaterThan(support);
	});

	it("a frontliner takes more than a carry in the same role", () => {
		const top = (kind: ChampionKind) =>
			damageTaken(kinds({ top: kind }), even, 80_000, 1800)[0] ?? 0;
		expect(top("tank")).toBeGreaterThan(top("engage"));
		expect(top("engage")).toBeGreaterThan(top("carry"));
	});

	it("is whole, never negative and adds up to the team's", async () => {
		await fc.assert(
			fc.property(
				deathsArb,
				fc.nat(250_000),
				fc.integer({ min: 0, max: 4800 }),
				(deaths, dealt, seconds) => {
					const taken = damageTaken(kinds(), deaths, dealt, seconds);
					for (const amount of taken) {
						expect(Number.isSafeInteger(amount)).toBe(true);
						expect(amount).toBeGreaterThanOrEqual(0);
					}
					expect(total(taken)).toBe(
						total(damageTaken(kinds(), even, dealt, seconds)),
					);
				},
			),
		);
	});

	it("dying more than the pros of the role raises what a player takes", () => {
		for (const index of ROLES.keys()) {
			const taken = (own: number) =>
				damageTaken(
					kinds(),
					even.map((_, i) => (i === index ? own : 2)),
					80_000,
					1800,
				)[index] ?? 0;
			expect(taken(2)).toBeGreaterThan(taken(0));
			expect(taken(6)).toBeGreaterThan(taken(2));
		}
	});

	it("one more death never makes a player take less", async () => {
		await fc.assert(
			fc.property(
				deathsArb,
				fc.constantFrom(...ROLES.keys()),
				(deaths, index) => {
					const more = deaths.map((n, i) => (i === index ? n + 1 : n));
					const of = (list: number[]) =>
						damageTaken(kinds(), list, 80_000, 1800)[index] ?? 0;
					// The team without deaths has no shares of them: a neutral split.
					fc.pre(total(deaths) > 0);
					expect(of(more)).toBeGreaterThanOrEqual(of(deaths));
				},
			),
		);
	});
});
