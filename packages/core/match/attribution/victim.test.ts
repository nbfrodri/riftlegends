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

	// #1927: the loser's first victim is drawn from the slot after the winner's
	// deaths, so one more or less linked both sides' victims: they were the same
	// role almost never. A point is over three standard errors of these games.
	it.each([1, 2, 3, 4])(
		"the first victims of slots 0 and %i of a fight share a role as often as by chance",
		(other) => {
			const games = Array.from({ length: DRAWS }, (_, seed) => {
				const game = state();
				const here = { ...game, context: { ...game.context, seed } };
				return [0, other].map(
					(kill) => fightVictims(here, "blue", slot(kill), ROLES, 1)[0] as Role,
				) as [Role, Role];
			});
			const [one, two] = [0, 1].map((side) =>
				shares(games.map((pair) => pair[side] as Role)),
			) as [Record<Role, number>, Record<Role, number>];
			const byChance = ROLES.reduce(
				(sum, role) => sum + (one[role] * two[role]) / 100,
				0,
			);
			const alike =
				(games.filter(([a, b]) => a === b).length / games.length) * 100;
			expect(alike).toBeGreaterThan(byChance - 1);
			expect(alike).toBeLessThan(byChance + 1);
		},
	);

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

describe("#1567 · gank victims", () => {
	const slot = (kill: number) => ({
		contest: CONTEST_IDS.gank,
		event: 0,
		kill,
	});
	// Half a point is over three standard errors of these draws.
	const victims = (
		lane: "top" | "mid" | "bot",
		alive: readonly Role[] = ROLES,
	) =>
		Array.from({ length: 5 * DRAWS }, (_, kill) =>
			gankVictim(state(), "blue", lane, slot(kill), alive),
		);

	it("property: the victim is up and of the ganked lane", () => {
		const lanes = { top: ["top"], mid: ["mid"], bot: ["bot", "support"] };
		fc.assert(
			fc.property(
				fc.nat(1000),
				fc.constantFrom("top", "mid", "bot" as const),
				fc.subarray([...ROLES]),
				(kill, lane, alive) => {
					const victim = gankVictim(state(), "blue", lane, slot(kill), alive);
					const can = lanes[lane].filter((r) => alive.includes(r as Role));
					if (can.length === 0) expect(victim).toBeUndefined();
					else expect(can).toContain(victim);
				},
			),
			{ numRuns: 300 },
		);
	});

	it("weights living bot laners by first pro gank deaths and mobility", () => {
		const { mobility } = state().context.blue;
		const adc = 668 * mobilityWeight("gank", "bot", mobility.bot);
		const support = 404 * mobilityWeight("gank", "support", mobility.support);
		const got = shares(victims("bot") as Role[]);
		expect(got.bot).toBeCloseTo((100 * adc) / (adc + support), 0);
		expect(got.support).toBeCloseTo((100 * support) / (adc + support), 0);
	});
	it("skips the kill when only the jungler is up", () => {
		for (const lane of ["top", "mid", "bot"] as const)
			expect(
				gankVictim(state(), "blue", lane, slot(0), ["jungle"]),
			).toBeUndefined();
	});
});
