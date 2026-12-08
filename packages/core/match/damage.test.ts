import { ROLES, type Role } from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CHAMPION_KINDS, type ChampionKind } from "./champion-kind";
import { DAMAGE_SHARE, damageWeights, splitDamage } from "./damage";

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const by = (parts: readonly number[]) =>
	Object.fromEntries(ROLES.map((role, i) => [role, parts[i]])) as Record<
		Role,
		number
	>;
type Kinds = Record<Role, ChampionKind | null>;
const none: Kinds = {
	top: null,
	jungle: null,
	mid: null,
	bot: null,
	support: null,
};
const kinds = fc.record(
	Object.fromEntries(
		ROLES.map((role) => [
			role,
			fc.option(fc.constantFrom(...CHAMPION_KINDS), { nil: null }),
		]),
	) as Record<Role, fc.Arbitrary<ChampionKind | null>>,
);
/** The pro mean game: 1,959 s. */
const MEAN = 1959;
const even = [10_000, 10_000, 10_000, 10_000, 10_000];

describe("R2 · damage by role, champion kind and game length (#326)", () => {
	it("role damage shares are the 100 % of the team", () => {
		expect(sum(Object.values(DAMAGE_SHARE))).toBe(10_000);
	});

	it("the split keeps the team total for any kinds and length", () => {
		fc.assert(
			fc.property(
				fc.array(fc.nat(30_000), { minLength: 5, maxLength: 5 }),
				kinds,
				fc.nat(4000),
				(own, team, seconds) => {
					const parts = splitDamage(own, damageWeights(team, seconds));
					expect(sum(parts)).toBe(sum(own));
					expect(parts.every((n) => n >= 0)).toBe(true);
				},
			),
		);
	});

	it("without kinds, at the pro mean length, it follows the role", () => {
		const parts = by(splitDamage(even, damageWeights(none, MEAN)));
		expect(parts.bot).toBeGreaterThan(parts.mid);
		expect(parts.mid).toBeGreaterThan(parts.top);
		expect(parts.top).toBeGreaterThan(parts.jungle);
		expect(parts.jungle).toBeGreaterThan(parts.support);
		expect(damageWeights(none, MEAN)).toEqual(
			ROLES.map((role) => DAMAGE_SHARE[role]),
		);
	});

	it("a mage support out-damages an enchanter with the same performance", () => {
		const mage = by(
			splitDamage(even, damageWeights({ ...none, support: "mage" }, MEAN)),
		);
		const enchanter = by(
			splitDamage(even, damageWeights({ ...none, support: "enchanter" }, MEAN)),
		);
		expect(mage.support).toBeGreaterThan(enchanter.support);
	});

	it("a tank top deals less than a mage top", () => {
		const tank = by(
			splitDamage(even, damageWeights({ ...none, top: "tank" }, MEAN)),
		);
		const mage = by(
			splitDamage(even, damageWeights({ ...none, top: "mage" }, MEAN)),
		);
		expect(tank.top).toBeLessThan(mage.top);
	});

	it("the ADC's share grows with the game and the top's and support's shrink", () => {
		const short = by(damageWeights(none, 25 * 60));
		const long = by(damageWeights(none, 40 * 60));
		expect(long.bot).toBeGreaterThan(short.bot);
		expect(long.top).toBeLessThan(short.top);
		expect(long.support).toBeLessThan(short.support);
	});

	it("the length stops counting outside the pro P5–P95 (1,501–2,553 s)", () => {
		expect(damageWeights(none, 600)).toEqual(damageWeights(none, 1501));
		expect(damageWeights(none, 4000)).toEqual(damageWeights(none, 2553));
		expect(damageWeights(none, 1600)).not.toEqual(damageWeights(none, 1501));
	});

	it("the support never out-damages the ADC with the same performance", () => {
		fc.assert(
			fc.property(kinds, fc.nat(4000), (team, seconds) => {
				const parts = by(splitDamage(even, damageWeights(team, seconds)));
				expect(parts.support).toBeLessThan(parts.bot);
			}),
		);
	});
});
