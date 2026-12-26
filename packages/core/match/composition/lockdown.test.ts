import { ROLES, type Role } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { abs } from "../../math";
import {
	compLockdown,
	type LockdownChampion,
	type LockdownTeam,
} from "./lockdown";

const champ = (change: Partial<LockdownChampion> = {}): LockdownChampion => ({
	archetypes: [],
	kit: [],
	ccKinds: [],
	cc: 0,
	mobility: 5,
	...change,
});
const controller = (change: Partial<LockdownChampion> = {}) =>
	champ({ ccKinds: ["targeted"], cc: 8, ...change });
const carry = (change: Partial<LockdownChampion> = {}) =>
	champ({ archetypes: ["carry"], mobility: 2, ...change });

/** Two reliable controllers on blue. */
const catchers: LockdownTeam = { top: controller(), support: controller() };
/** Two immobile carries on red, nobody to protect them. */
const exposed: LockdownTeam = {
	mid: carry(),
	bot: carry({ archetypes: ["hypercarry"] }),
};

describe("C7 · crowd control against immobile carries (#350)", () => {
	it("two reliable controllers on two unprotected immobile carries give 3 points", () => {
		const result = compLockdown(catchers, exposed);
		expect(result.blue).toMatchObject({
			controllers: 2,
			exposed: 2,
			protectors: 0,
			value: 10_000,
		});
		expect(result.red.value).toBe(0);
		expect(result.points).toBe(30_000);
	});

	it("each controller and each exposed carry adds half of its signal", () => {
		const one = compLockdown(
			{ top: controller({ ccKinds: ["knockup"], cc: 7 }) },
			{ bot: carry({ mobility: 3 }) },
		);
		expect(one.blue.value).toBe(2500);
		expect(one.points).toBe(7500);
		// A third controller or carry adds nothing past the full signal.
		const more = compLockdown(
			{ ...catchers, jungle: controller() },
			{ ...exposed, top: carry() },
		);
		expect(more.points).toBe(30_000);
	});

	it("a mobile carry escapes the lockdown", () => {
		const mobile = compLockdown(catchers, { bot: carry({ mobility: 4 }) });
		expect(mobile.blue.exposed).toBe(0);
		expect(mobile.points).toBe(0);
	});

	it("only reliable CC counts: targeted or knockup with cc 7 or more", () => {
		const weak = compLockdown({ top: controller({ cc: 6 }) }, { bot: carry() });
		const skillshots = compLockdown(
			{ top: controller({ ccKinds: ["skillshot", "area"] }) },
			{ bot: carry() },
		);
		const unknown = compLockdown(
			{ top: controller({ ccKinds: undefined }) },
			{ bot: carry() },
		);
		for (const result of [weak, skillshots, unknown]) {
			expect(result.blue.controllers).toBe(0);
			expect(result.points).toBe(0);
		}
	});

	it("each rival protector covers a quarter, up to three quarters", () => {
		const covered = (protectors: LockdownTeam) =>
			compLockdown(catchers, { ...exposed, ...protectors }).points;
		expect(covered({ support: champ({ archetypes: ["peel"] }) })).toBe(22_500);
		expect(
			covered({
				support: champ({ kit: ["enchanter"] }),
				top: champ({ kit: ["disengage"] }),
			}),
		).toBe(15_000);
		const wall = Object.fromEntries(
			(["top", "jungle", "support"] as const).map((role) => [
				role,
				champ({ archetypes: ["peel"] }),
			]),
		);
		expect(covered(wall)).toBe(7500);
		expect(
			covered({ ...wall, mid: carry({ archetypes: ["carry", "peel"] }) }),
		).toBe(7500);
	});

	it("is a margin: the same lockdown on both sides is neutral", () => {
		const both = { ...catchers, ...exposed };
		expect(compLockdown(both, both).points).toBe(0);
	});
});

const champion = fc.record({
	archetypes: fc.subarray(["carry", "hypercarry", "peel"] as const),
	kit: fc.subarray(["enchanter", "disengage"] as const),
	ccKinds: fc.option(
		fc.subarray(["targeted", "skillshot", "area", "knockup"] as const),
		{ nil: undefined },
	),
	cc: fc.nat(10),
	mobility: fc.nat(10),
});
const team = fc.record(
	Object.fromEntries(ROLES.map((role) => [role, champion])) as Record<
		Role,
		typeof champion
	>,
	{ requiredKeys: [] },
);

describe("C8 · mirror, monotony and cap of the lockdown (#350)", () => {
	it("swapping sides swaps the points, which never pass 3", async () => {
		await fc.assert(
			fc.property(team, team, (blue, red) => {
				const points = compLockdown(blue, red).points;
				expect(compLockdown(red, blue).points).toBe(-points || 0);
				expect(abs(points)).toBeLessThanOrEqual(30_000);
			}),
		);
	});

	it("a rival protector more never helps the attacker", async () => {
		await fc.assert(
			fc.property(team, team, fc.constantFrom(...ROLES), (blue, red, role) => {
				const theirs = red[role];
				if (!theirs || theirs.archetypes.includes("peel")) return;
				const before = compLockdown(blue, red).points;
				const after = compLockdown(blue, {
					...red,
					[role]: { ...theirs, archetypes: [...theirs.archetypes, "peel"] },
				}).points;
				expect(after).toBeLessThanOrEqual(before);
			}),
		);
	});
});
