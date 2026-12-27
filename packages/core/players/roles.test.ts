import {
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { type Fixed, SCALE } from "../math/fixed";
import { max as maxOf, min as minOf } from "../math/int";
import {
	combineOffRoleCosts,
	knownPositions,
	levelInRole,
	offRoleCost,
	preseasonMainRole,
	roleMastery,
} from "./roles";

const attributes = (
	overrides: Partial<Record<PlayerAttribute, number>> = {},
) => ({
	...(Object.fromEntries(PLAYER_ATTRIBUTES.map((key) => [key, 50])) as Record<
		PlayerAttribute,
		number
	>),
	...overrides,
});

const fixed = (value: number) => value as Fixed;
const MAX = fixed(3000);

const percent = fc.integer({ min: 0, max: 100 });
const share = fc.integer({ min: 0, max: SCALE }).map(fixed);

describe("mastery by position (R1)", () => {
	test.each<[Role, Record<Role, number>]>([
		["top", { top: 100, jungle: 0, mid: 25, bot: 0, support: 0 }],
		["jungle", { top: 0, jungle: 100, mid: 0, bot: 0, support: 0 }],
		["mid", { top: 25, jungle: 0, mid: 100, bot: 0, support: 0 }],
		["bot", { top: 0, jungle: 0, mid: 0, bot: 100, support: 25 }],
		["support", { top: 0, jungle: 0, mid: 0, bot: 25, support: 100 }],
	])(
		"a %s without secondary positions only knows the close one",
		(role, expected) => {
			expect(roleMastery({ role })).toEqual(expected);
		},
	);

	test("secondary positions keep their own mastery", () => {
		expect(
			roleMastery({
				role: "top",
				roles: [
					{ role: "jungle", mastery: 53 },
					{ role: "mid", mastery: 75 },
				],
			}),
		).toEqual({ top: 100, jungle: 53, mid: 75, bot: 0, support: 0 });
	});

	test.each([
		[24, 25],
		[25, 25],
		[26, 26],
	])("a close position at %i counts as %i", (mastery, expected) => {
		const player = { role: "mid", roles: [{ role: "top", mastery }] } as const;
		expect(roleMastery(player).top).toBe(expected);
	});
});

describe("level in a position (R2)", () => {
	test("is the player's level in the main position", () => {
		const player = {
			role: "mid",
			level: 83,
			attributes: attributes({ mechanics: 97, vision: 12 }),
		} as const;
		expect(levelInRole(player, "mid")).toBe(83);
	});

	// Support weighs both three times over 39: +300/39 there, +100/39 in mid.
	test.each([
		[100, 77],
		[0, 63],
	])(
		"moves by what the position asks for: vision and communication at %i give %i",
		(value, expected) => {
			const player = {
				role: "mid",
				level: 70,
				attributes: attributes({ vision: value, communication: value }),
			} as const;
			expect(levelInRole(player, "support")).toBe(expected);
		},
	);

	test("weighs the six key attributes of the ADC by their own total", () => {
		// Equal attributes: both means are 50 only if each divides by its weights.
		const player = {
			role: "mid",
			level: 70,
			attributes: attributes(),
		} as const;
		expect(levelInRole(player, "bot")).toBe(70);
	});

	test("stays within 0 and 100", () => {
		const vision = attributes({
			vision: 100,
			communication: 100,
			shotcalling: 100,
		});
		expect(
			levelInRole({ role: "top", level: 100, attributes: vision }, "support"),
		).toBe(100);
		expect(
			levelInRole({ role: "support", level: 0, attributes: vision }, "top"),
		).toBe(0);
	});
});

describe("cost of a position with little mastery (R3, R4)", () => {
	test.each([
		{ mastery: 0, versatility: 0, base: 3000, relief: 0, cost: 3000 },
		{ mastery: 0, versatility: 100, base: 3000, relief: -1500, cost: 1500 },
		{ mastery: 64, versatility: 85, base: 1080, relief: -459, cost: 621 },
		{ mastery: 100, versatility: 0, base: 0, relief: 0, cost: 0 },
	])(
		"mastery $mastery and Versatility $versatility cost $cost",
		({ mastery, versatility, base, relief, cost }) => {
			expect(offRoleCost({ mastery, versatility, max: MAX })).toEqual({
				cost,
				causes: { mastery: base, versatility: relief },
			});
		},
	);

	test("rounds half to even", () => {
		const cost = (max: number) =>
			offRoleCost({ mastery: 50, versatility: 0, max: fixed(max) }).cost;
		expect([cost(1), cost(3)]).toEqual([0, 2]);
	});

	test("more mastery or more Versatility never costs more", async () => {
		await fc.assert(
			fc.property(
				fc.tuple(percent, percent),
				fc.tuple(percent, percent),
				share,
				(masteries, versatilities, max) => {
					const worst = offRoleCost({
						mastery: minOf(...masteries),
						versatility: minOf(...versatilities),
						max,
					});
					const best = offRoleCost({
						mastery: maxOf(...masteries),
						versatility: maxOf(...versatilities),
						max,
					});
					expect(best.cost).toBeLessThanOrEqual(worst.cost);
				},
			),
		);
	});

	test("the causes add up to a cost between 0 and the maximum", async () => {
		await fc.assert(
			fc.property(percent, percent, share, (mastery, versatility, max) => {
				const { cost, causes } = offRoleCost({ mastery, versatility, max });
				expect(causes.mastery + causes.versatility).toBe(cost);
				expect(causes.versatility).toBeLessThanOrEqual(0);
				expect(cost).toBeGreaterThanOrEqual(0);
				expect(cost).toBeLessThanOrEqual(max);
			}),
		);
	});

	test.each([
		{ mastery: -1, versatility: 0, max: MAX },
		{ mastery: 101, versatility: 0, max: MAX },
		{ mastery: 0, versatility: 101, max: MAX },
		{ mastery: 0, versatility: 0, max: fixed(SCALE + 1) },
		{ mastery: 0.5, versatility: 0, max: MAX },
	])("rejects values out of range: %o", (input) => {
		expect(() => offRoleCost(input)).toThrow(RangeError);
	});
});

describe("together with an off-position champion (R5)", () => {
	test("multiplies both costs and keeps a cause for each", () => {
		expect(
			combineOffRoleCosts({ position: fixed(2000), champion: fixed(3000) }),
		).toEqual({ factor: 5600, causes: { position: -2000, champion: -2400 } });
	});

	test("without costs the attributes count in full", () => {
		expect(
			combineOffRoleCosts({ position: fixed(0), champion: fixed(0) }),
		).toEqual({ factor: SCALE, causes: { position: 0, champion: 0 } });
	});

	test("adding either cost never improves, and the causes explain the factor", async () => {
		await fc.assert(
			fc.property(share, share, (position, champion) => {
				const none = fixed(0);
				const both = combineOffRoleCosts({ position, champion });
				const onlyPosition = combineOffRoleCosts({ position, champion: none });
				const onlyChampion = combineOffRoleCosts({ position: none, champion });
				expect(both.factor).toBeLessThanOrEqual(onlyPosition.factor);
				expect(both.factor).toBeLessThanOrEqual(onlyChampion.factor);
				expect(both.factor).toBeGreaterThanOrEqual(0);
				expect(SCALE + both.causes.position + both.causes.champion).toBe(
					both.factor,
				);
			}),
		);
	});

	test.each([-1, SCALE + 1])("rejects a cost of %i", (cost) => {
		expect(() =>
			combineOffRoleCosts({ position: fixed(cost), champion: fixed(0) }),
		).toThrow(RangeError);
		expect(() =>
			combineOffRoleCosts({ position: fixed(0), champion: fixed(cost) }),
		).toThrow(RangeError);
	});
});

describe("main position in the preseason (R6)", () => {
	const none = { top: 0, jungle: 0, mid: 0, bot: 0, support: 0 };

	test("moves to the position with the most mastery", () => {
		expect(preseasonMainRole("mid", { ...none, mid: 76, bot: 90 })).toBe("bot");
	});

	test.each(["mid", "bot"] as const)("a tie keeps %s", (main) => {
		expect(preseasonMainRole(main, { ...none, mid: 100, bot: 100 })).toBe(main);
	});

	test("a tie between two new positions follows the order of the roles", () => {
		expect(
			preseasonMainRole("mid", { ...none, mid: 60, support: 80, jungle: 80 }),
		).toBe("jungle");
	});

	test("a player as created keeps the main position", async () => {
		await fc.assert(
			fc.property(fc.constantFrom(...ROLES), (role) => {
				expect(preseasonMainRole(role, roleMastery({ role }))).toBe(role);
			}),
		);
	});
});

describe("positions the player card shows (U1)", () => {
	test("a player without secondary positions only has the main one", () => {
		// The close position starts at 25, below what the card shows.
		expect(knownPositions({ role: "mid" })).toEqual([
			{ role: "mid", mastery: 100 },
		]);
	});

	test("the main one goes first and then those from 40, the best known first", () => {
		expect(
			knownPositions({
				role: "top",
				roles: [
					{ role: "jungle", mastery: 40 },
					{ role: "mid", mastery: 75 },
					{ role: "support", mastery: 39 },
				],
			}),
		).toEqual([
			{ role: "top", mastery: 100 },
			{ role: "mid", mastery: 75 },
			{ role: "jungle", mastery: 40 },
		]);
	});

	test("a secondary position at 100 stays behind the main one", () => {
		expect(
			knownPositions({
				role: "support",
				roles: [{ role: "bot", mastery: 100 }],
			}).map(({ role }) => role),
		).toEqual(["support", "bot"]);
	});
});
