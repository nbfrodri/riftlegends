import { type MatchEvent, ROLES, type Role } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { idiv } from "../math/int";
import { lazy } from "../test/lazy";
import type { Contest } from "./contests/contest";
import { kill } from "./contests/lane";
import { paidByRole } from "./economy";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { playMinute } from "./loop";
import { createMatch, type MatchState } from "./state";

// Plan 38, #2186. Patch 26.01: a player who dies without a spree is worth less
// next time, one gold less for each 2.5 his death paid, down to 50; what he
// earns gives it back.

const { economy } = fictionalMatchContent.rules;
/** Nobody is over level 6 and first blood is gone. */
const base = lazy(() => {
	const state = createMatch(matchSetup());
	return { ...state, blue: { ...state.blue, kills: 1 } };
});

const falls = (victim: Role, assists: readonly Role[] = []) =>
	kill(base(), "blue", "top", victim, assists);

/** What each side is paid for `kills` before the price of their victims. */
const baseGold = (kills: MatchEvent["kills"]) => {
	const gold = { blue: 0, red: 0 };
	for (const { killer, assists } of kills)
		gold[base().context.slots.get(killer)?.side ?? "blue"] +=
			economy.kill + (assists.length > 0 ? economy.assist : 0);
	return gold;
};

/** The minute after `state`, with `kills` in one play of blue. */
const minuteWith = (
	state: MatchState,
	kills: MatchEvent["kills"],
	side: "blue" | "red" = "blue",
) => {
	const contest: Contest = {
		id: 100,
		due: () => true,
		resolve: () => [
			{
				kind: "fight",
				zone: "baron-pit",
				side,
				second: 0,
				chance: 5000,
				causes: [],
				gold: baseGold(kills),
				kills: kills.map((each, i) => ({ ...each, fightSecond: i })),
			},
		],
	};
	const { state: next, events } = playMinute(state, [contest]);
	return { state: next, event: events[0] as MatchEvent };
};
const discounts = (event: MatchEvent) =>
	event.kills.map(({ discount = 0 }) => discount);

describe("the price of a victim who keeps dying (#2186)", () => {
	it("falls one gold per 2.5 paid for his last death", () => {
		const { event } = minuteWith(base(), [falls("mid"), falls("mid")]);
		// 300 paid to the killer alone.
		expect(discounts(event)).toEqual([0, 120]);
	});

	it("falls more when his killers shared assists, and they lose half as much", () => {
		const { event } = minuteWith(base(), [
			falls("mid", ["jungle"]),
			falls("mid", ["jungle"]),
		]);
		// 300 and 150 paid.
		expect(discounts(event)).toEqual([0, 180]);
		const { slots } = base().context;
		const paid = paidByRole(event, slots, economy).blue;
		expect(paid[ROLES.indexOf("top")]).toBe(300 + 120);
		expect(paid[ROLES.indexOf("jungle")]).toBe(150 + 60);
	});

	it("never pays less than 50, however often he dies", () => {
		const deaths = Array.from({ length: 8 }, () => falls("mid"));
		const { event } = minuteWith(base(), deaths);
		const prices = discounts(event).map((discount) => economy.kill - discount);
		expect(prices.at(-1)).toBe(50);
		for (const [i, price] of prices.slice(1).entries())
			expect(price).toBeLessThanOrEqual(prices[i] as number);
	});

	it("comes back with what he farms, and the ambient gold does not count", () => {
		const mid = ROLES.indexOf("mid");
		let { state } = minuteWith(base(), [falls("mid")]);
		// He is back in lane, and a whole minute of farm comes in.
		state = minuteWith(state, []).state;
		const { event } = minuteWith(state, [falls("mid")]);
		const farm = (state.context.farm.red[mid] as number) - 122;
		const back = 2 * idiv(farm, 5);
		const [discount = 0] = discounts(event);
		expect(discount).toBeLessThan(120);
		// The seconds he was down farm nothing.
		expect(discount).toBeGreaterThanOrEqual(120 - back);
	});

	it("comes back with his kills, one gold per 3", () => {
		const answer = kill(base(), "red", "mid", "top", []);
		const { event } = minuteWith(base(), [falls("mid"), answer, falls("mid")]);
		expect(discounts(event)).toEqual([0, 0, 120 - 100]);
	});

	it("comes back with his assists too, and with the shutdown he takes", () => {
		const helper = kill(base(), "red", "mid", "jungle", []);
		const helped = minuteWith(base(), [
			helper,
			falls("top", ["jungle"]),
			helper,
		]);
		// The 150 of the assists are all his.
		expect(discounts(helped.event)).toEqual([0, 0, 120 - 50]);

		const spree = [falls("mid"), falls("jungle"), falls("support")];
		const ended = minuteWith(base(), [
			...spree,
			kill(base(), "red", "mid", "top", []),
			falls("mid"),
		]);
		expect(ended.event.kills[3]).toHaveProperty("shutdown", 150);
		// 450 paid, 150 back: the 300 of the kill alone would leave 20.
		expect(discounts(ended.event)).toEqual([0, 0, 0, 0, 0]);
	});

	it("a shutdown is paid whole and leaves its victim at his base price", () => {
		const spree = Array.from({ length: 3 }, () => falls("jungle"));
		const ended = kill(base(), "red", "mid", "top", []);
		const { event } = minuteWith(base(), [...spree, ended, ended]);
		const [shutdown, after] = event.kills.slice(3);
		expect(shutdown).toHaveProperty("shutdown", 150);
		expect(shutdown).not.toHaveProperty("discount");
		expect(after).not.toHaveProperty("discount");
	});

	it("whatever the kills, each pays its killer 50 at least and the side what its players get", async () => {
		const roles = fc.constantFrom(...ROLES);
		const deaths = fc.array(
			fc.record({
				killer: roles,
				victim: roles,
				helpers: fc.subarray([...ROLES]),
				blue: fc.boolean(),
			}),
			{ minLength: 1, maxLength: 12 },
		);
		await fc.assert(
			fc.property(deaths, (list) => {
				const kills = list.map(({ killer, victim, helpers, blue }) =>
					kill(
						base(),
						blue ? "blue" : "red",
						killer,
						victim,
						helpers.filter((role) => role !== killer),
					),
				);
				const { event } = minuteWith(base(), kills);
				for (const each of event.kills) {
					const { levelGold = 0, discount = 0, shutdown = 0 } = each;
					expect(economy.kill + levelGold - discount).toBeGreaterThanOrEqual(
						50,
					);
					if (shutdown > 0) expect(discount).toBe(0);
				}
				const paid = paidByRole(event, base().context.slots, economy);
				for (const side of ["blue", "red"] as const)
					expect(paid[side].reduce((sum, gold) => sum + gold, 0)).toBe(
						event.gold[side],
					);
			}),
		);
	});
});
