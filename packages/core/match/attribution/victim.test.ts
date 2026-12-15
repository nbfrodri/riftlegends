import { ROLES, type Role } from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { min } from "../../math/int";
import { CONTEST_IDS } from "../../rng/scopes";
import { lazy } from "../../test/lazy";
import { matchSetup } from "../fixtures/setup";
import { createMatch } from "../state";
import { meleeWeight, mobilityWeight } from "./champion-weights";
import { fightVictims, gankVictim } from "./victim";

const state = lazy(() => ({ ...createMatch(matchSetup()), minute: 20 }));
const DRAWS = 20_000;

/** Share in % of each role among `victims`. */
function shares(victims: readonly Role[]) {
	return Object.fromEntries(
		ROLES.map((role) => [
			role,
			(victims.filter((v) => v === role).length / victims.length) * 100,
		]),
	) as Record<Role, number>;
}

describe("#1227 · fight victims by role, from the pros' deaths from 14:00", () => {
	const slot = (kill: number) => ({
		contest: CONTEST_IDS.fight,
		event: 0,
		kill,
	});

	it("property: draws `count` different roles among those up, the same for the same slot", () => {
		fc.assert(
			fc.property(
				fc.nat(1000),
				fc.subarray([...ROLES]),
				fc.integer({ min: 0, max: 6 }),
				(kill, alive, count) => {
					const drawn = fightVictims(state(), "blue", slot(kill), alive, count);
					expect(drawn).toHaveLength(min(count, alive.length));
					expect(new Set(drawn).size).toBe(drawn.length);
					for (const role of drawn) expect(alive).toContain(role);
					expect(
						fightVictims(state(), "blue", slot(kill), alive, count),
					).toEqual(drawn);
				},
			),
			{ numRuns: 300 },
		);
	});

	it("one victim of a full team follows the pro deaths: the jungler most, the ADC least", () => {
		const victims = Array.from(
			{ length: DRAWS },
			(_, kill) =>
				fightVictims(state(), "blue", slot(kill), ROLES, 1)[0] as Role,
		);
		const got = shares(victims);
		// Pro deaths from 14:00 (1,721 timelines of 2026): top 20.65, jungle
		// 21.95, mid 19.12, ADC 17.72 and support 20.55 %, the support's by
		// whether his champion is melee (#1548).
		const pro = {
			top: 20.65,
			jungle: 21.95,
			mid: 19.12,
			bot: 17.72,
			support: 20.55,
		};
		const { melee } = state().context.blue;
		const weighed = Object.fromEntries(
			ROLES.map((role) => [role, pro[role] * meleeWeight(role, melee[role])]),
		) as Record<Role, number>;
		const total = ROLES.reduce((sum, role) => sum + weighed[role], 0);
		for (const role of ROLES)
			expect(got[role]).toBeCloseTo((weighed[role] / total) * 100, 0);
		expect(got.jungle).toBeGreaterThan(got.bot);
	});
});

describe("#1227 · gank victims: a laner of the lane or the jungler", () => {
	const slot = (kill: number) => ({
		contest: CONTEST_IDS.gank,
		event: 0,
		kill,
	});
	const victims = (
		lane: "top" | "mid" | "bot",
		alive: readonly Role[] = ROLES,
	) =>
		Array.from({ length: DRAWS }, (_, kill) =>
			gankVictim(state(), "blue", lane, slot(kill), alive),
		);

	it("property: the victim is up and of the ganked lane or the jungler", () => {
		const lanes = { top: ["top"], mid: ["mid"], bot: ["bot", "support"] };
		fc.assert(
			fc.property(
				fc.nat(1000),
				fc.constantFrom("top", "mid", "bot" as const),
				fc.subarray([...ROLES]),
				(kill, lane, alive) => {
					const victim = gankVictim(state(), "blue", lane, slot(kill), alive);
					const can = [...lanes[lane], "jungle"].filter((r) =>
						alive.includes(r as Role),
					);
					if (can.length === 0) expect(victim).toBeUndefined();
					else expect(can).toContain(victim);
				},
			),
			{ numRuns: 300 },
		);
	});

	it("each role of a gank dies its share of the pros' early skirmish deaths, weighted by the laners' mobility (the jungler about 40 % of top ganks and 15 % of bot ones)", () => {
		// Pro deaths before 14:00 within 15 s of another: top 812, jungle 1,639,
		// mid 1,041, ADC 1,405 and support 1,702. The jungler can die in any of
		// the three lanes, so each laner counts three times; each laner weighs
		// by his champion's mobility (#1548).
		const { mobility } = state().context.blue;
		const laner = (role: Role, deaths: number) =>
			deaths * 3 * mobilityWeight("gank", role, mobility[role]);
		const weights = {
			top: { top: laner("top", 812) },
			mid: { mid: laner("mid", 1041) },
			bot: { bot: laner("bot", 1405), support: laner("support", 1702) },
		};
		for (const lane of ["top", "mid", "bot"] as const) {
			const each: Partial<Record<Role, number>> = {
				...weights[lane],
				jungle: 1639 * 10_000,
			};
			const total = Object.values(each).reduce((a, b) => a + (b ?? 0), 0);
			const got = shares(victims(lane) as Role[]);
			for (const [role, weight] of Object.entries(each))
				expect(got[role as Role], `${lane} ${role}`).toBeCloseTo(
					((weight ?? 0) / total) * 100,
					0,
				);
		}
	});

	it("with the laner down, the jungler still dies", () => {
		const got = victims("mid", ["top", "jungle", "bot", "support"]);
		expect(got.every((role) => role === "jungle")).toBe(true);
	});
});
