import { ROLES, type Role } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { abs, min } from "../../math";
import {
	compDamageProfile,
	type DamageChampion,
	type DamageTeam,
} from "./damage-profile";

type Split = readonly [number, number, number];

const champ = (change: Partial<DamageChampion> = {}): DamageChampion => ({
	damage: "mixed",
	archetypes: [],
	kit: [],
	frontline: 0,
	...change,
});
/** Five champions alike, one per role. */
const five = (change: Partial<DamageChampion> = {}): DamageTeam =>
	Object.fromEntries(ROLES.map((role) => [role, champ(change)]));
const dealing = (split: Split) => five({ split });
/** A rival whose frontline is as strong as it gets (5 × 10 × 300, capped). */
const wall = five({ split: [50, 50, 0], frontline: 10 });
const mixed = dealing([50, 50, 0]);

describe("C7 · damage profile against the rival frontline (#350)", () => {
	it("punishes damage of one type against a strong frontline by 3 points", () => {
		const result = compDamageProfile(dealing([0, 100, 0]), wall);
		expect(result.blue).toMatchObject({
			physical: 0,
			magic: 10_000,
			true: 0,
			concentration: 10_000,
			rivalFrontline: 10_000,
			penalty: 30_000,
		});
		expect(result.red.penalty).toBe(0);
		expect(result.points).toBe(-30_000);
	});

	it("keeps mixed damage neutral up to 65 % of one type", () => {
		expect(compDamageProfile(mixed, wall).points).toBe(0);
		expect(compDamageProfile(dealing([65, 35, 0]), wall).points).toBe(0);
		// 66 %: (6,600 − 6,500) / 3,500 = 286 per 10,000, times 3 points.
		const above = compDamageProfile(dealing([66, 34, 0]), wall);
		expect(above.blue.concentration).toBe(286);
		expect(above.points).toBe(-858);
	});

	it("counts true damage in the total and out of the maximum", () => {
		expect(compDamageProfile(dealing([50, 0, 50]), wall).points).toBe(0);
		// 70 % physical: (7,000 − 6,500) / 3,500 = 1,429 per 10,000.
		const partly = compDamageProfile(dealing([70, 0, 30]), wall);
		expect(partly.blue).toMatchObject({ physical: 7000, true: 3000 });
		expect(partly.points).toBe(-4287);
		expect(compDamageProfile(dealing([100, 0, 0]), wall).points).toBe(-30_000);
	});

	it("gives no penalty against a rival without frontline", () => {
		const open = five({ split: [50, 50, 0], frontline: 0 });
		const result = compDamageProfile(dealing([0, 100, 0]), open);
		expect(result.blue.rivalFrontline).toBe(0);
		expect(result.points).toBe(0);
	});

	it("counts each tank as a frontline of 6 at least", () => {
		const rival = (archetypes: DamageChampion["archetypes"]): DamageTeam => ({
			top: champ({ split: [50, 50, 0], frontline: 2, archetypes }),
		});
		const soft = compDamageProfile(dealing([100, 0, 0]), rival([]));
		const tank = compDamageProfile(dealing([100, 0, 0]), rival(["tank"]));
		expect(soft.blue.rivalFrontline).toBe(600);
		expect(tank.blue.rivalFrontline).toBe(1800);
		expect(tank.points).toBe(-5400);
	});

	it("weighs each champion by the damage its role and kind are expected to deal", () => {
		const magicIn = (role: Role): DamageTeam => ({
			...dealing([100, 0, 0]),
			[role]: champ({ split: [0, 100, 0] }),
		});
		const bot = compDamageProfile(magicIn("bot"), wall).blue.magic;
		const support = compDamageProfile(magicIn("support"), wall).blue.magic;
		expect(bot).toBeGreaterThan(support);
	});

	it("falls back to the damage type without a split, and utility weighs nothing", () => {
		const physical = five({ damage: "physical" });
		expect(compDamageProfile(physical, wall).blue.physical).toBe(10_000);
		expect(compDamageProfile(five({ damage: "mixed" }), wall).points).toBe(0);
		const helped: DamageTeam = {
			...five({ damage: "magic" }),
			support: champ({ damage: "utility" }),
		};
		expect(compDamageProfile(helped, wall).blue.magic).toBe(10_000);
	});

	it("gives no penalty to a team without damage or without picks", () => {
		const none = compDamageProfile(five({ damage: "utility" }), wall);
		expect(none.blue).toMatchObject({
			physical: 0,
			magic: 0,
			true: 0,
			penalty: 0,
		});
		expect(compDamageProfile({}, wall).points).toBe(0);
	});

	it("ignores antiAp and antiAd, which only count in lane", () => {
		const anti = five({
			split: [50, 50, 0],
			frontline: 10,
			kit: ["antiAp", "antiAd"],
		});
		const magic = dealing([0, 100, 0]);
		expect(compDamageProfile(magic, anti)).toEqual(
			compDamageProfile(magic, wall),
		);
	});
});

const split = fc.tuple(fc.nat(100), fc.nat(100)).map(([a, b]): Split => {
	const [lo, hi] = a < b ? [a, b] : [b, a];
	return [lo, hi - lo, 100 - hi];
});
const champion = fc.record({
	damage: fc.constantFrom("physical", "magic", "mixed", "utility" as const),
	archetypes: fc.subarray(["tank", "carry", "hypercarry", "peel"] as const),
	kit: fc.constant<NonNullable<DamageChampion["kit"]>>([]),
	frontline: fc.nat(10),
	split: fc.option(split, { nil: undefined }),
});
const team = fc.record(
	Object.fromEntries(ROLES.map((role) => [role, champion])) as Record<
		Role,
		typeof champion
	>,
	{ requiredKeys: [] },
);

describe("C8 · monotony, mirror and cap of the damage profile (#350)", () => {
	it("concentrating physical or magic damage never helps the attacker", async () => {
		await fc.assert(
			fc.property(
				team,
				team,
				fc.constantFrom(...ROLES),
				fc.integer({ min: 1, max: 100 }),
				(blue, red, role, amount) => {
					const before = compDamageProfile(blue, red);
					const mine = blue[role];
					if (!mine?.split) return;
					const { physical, magic } = before.blue;
					// Move damage of the other kinds into the team's dominant one.
					const into = physical >= magic ? 0 : 1;
					const next = [...mine.split] as [number, number, number];
					let left = amount;
					for (const from of [1 - into, 2]) {
						const moved = min(left, next[from] as number);
						next[from] = (next[from] as number) - moved;
						next[into] = (next[into] as number) + moved;
						left -= moved;
					}
					const after = compDamageProfile(
						{ ...blue, [role]: { ...mine, split: next } },
						red,
					);
					expect(after.points).toBeLessThanOrEqual(before.points);
				},
			),
		);
	});

	it("a stronger rival frontline never helps the attacker", async () => {
		await fc.assert(
			fc.property(
				team,
				team,
				fc.constantFrom(...ROLES),
				fc.integer({ min: 1, max: 10 }),
				(blue, red, role, more) => {
					const theirs = red[role];
					if (!theirs) return;
					const stronger = {
						...theirs,
						frontline: min(10, theirs.frontline + more),
					};
					const before = compDamageProfile(blue, red).points;
					const after = compDamageProfile(blue, {
						...red,
						[role]: stronger,
					}).points;
					expect(after).toBeLessThanOrEqual(before);
				},
			),
		);
	});

	it("a rival tank never lowers the attacker's penalty", async () => {
		// A tank also deals less damage than its role's mean (#326), which moves
		// the rival's own profile: only the attacker's penalty is at equal rest.
		await fc.assert(
			fc.property(team, team, fc.constantFrom(...ROLES), (blue, red, role) => {
				const theirs = red[role];
				if (!theirs || theirs.archetypes.includes("tank")) return;
				const tank = {
					...theirs,
					archetypes: [...theirs.archetypes, "tank" as const],
				};
				const before = compDamageProfile(blue, red).blue.penalty;
				const after = compDamageProfile(blue, { ...red, [role]: tank }).blue
					.penalty;
				expect(after).toBeGreaterThanOrEqual(before);
			}),
		);
	});

	it("swapping sides swaps the points, which never pass 3", async () => {
		await fc.assert(
			fc.property(team, team, (blue, red) => {
				const points = compDamageProfile(blue, red).points;
				expect(compDamageProfile(red, blue).points).toBe(-points || 0);
				expect(abs(points)).toBeLessThanOrEqual(30_000);
			}),
		);
	});
});
