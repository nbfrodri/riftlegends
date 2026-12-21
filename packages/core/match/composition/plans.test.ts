import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { abs } from "../../math/int";
import { proLines } from "../calibration/pro-crossings";
import { PHASES } from "../profile";
import type { IdentityId } from "./identities";
import {
	gamePlan,
	imposed,
	jointWeight,
	PLAYS,
	type Play,
	planPlays,
	planPoints,
} from "./plans";

const IDENTITIES = [
	"siege",
	"collapse",
	"backline",
	"dive",
	"ambush",
	"sidelanes",
	"earlyTempo",
	"lateScaling",
] as const satisfies readonly IdentityId[];
const alone = (primary: IdentityId | null) =>
	gamePlan({ primary, secondary: null });
const identity = fc.constantFrom(...IDENTITIES);
const weight = fc.integer({ min: 4000, max: 16_000 });

describe("J1 · what each identity goes for and avoids (plan 08)", () => {
	const from14 = ["mid", "late"] as const;
	const goes: readonly [
		IdentityId,
		readonly Play[],
		readonly Play[],
		readonly ("early" | "mid" | "late")[],
	][] = [
		["siege", ["poke"], ["fight", "objectiveFight", "engage"], from14],
		[
			"collapse",
			["fight", "objectiveFight", "engage"],
			["poke", "sidePressure"],
			from14,
		],
		["backline", ["engage", "midPush"], ["hunt", "sidePush"], from14],
		["ambush", ["hunt"], ["fight", "objectiveFight"], from14],
		["sidelanes", ["sidePressure", "sidePush"], ["fight"], from14],
		["dive", ["dive"], ["poke"], from14],
		["earlyTempo", ["invade", "gank", "pit"], [], ["early"]],
		["lateScaling", [], ["invade", "gank", "pit"], ["early"]],
		["lateScaling", [], ["fight", "objectiveFight"], ["mid"]],
		["lateScaling", ["fight", "objectiveFight", "pit"], [], ["late"]],
	];
	it.each(goes)("%s goes for %j and avoids %j in %j", (id, more, less, at) => {
		const plan = alone(id);
		for (const phase of at) {
			for (const play of more)
				expect(plan[play][phase]).toBeGreaterThan(10_000);
			for (const play of less) expect(plan[play][phase]).toBeLessThan(10_000);
		}
	});

	it("engage looks for a fight most with an objective up", () => {
		const { fight, objectiveFight } = alone("collapse");
		expect(objectiveFight.mid).toBeGreaterThan(fight.mid);
	});

	it("a team without an identity has a neutral plan", () => {
		for (const play of PLAYS)
			for (const phase of PHASES) expect(alone(null)[play][phase]).toBe(10_000);
	});

	it("weighs a primary 75 % and a secondary 25 %, as the crossings", () => {
		fc.assert(
			fc.property(
				identity,
				identity,
				fc.constantFrom(...PLAYS),
				fc.constantFrom(...PHASES),
				(primary, secondary, play, phase) => {
					const both = gamePlan({ primary, secondary })[play][phase];
					expect(4 * both).toBe(
						3 * alone(primary)[play][phase] + alone(secondary)[play][phase],
					);
				},
			),
		);
	});
});

describe("what the player is told of a plan (#355)", () => {
	it("lists the plays it moves, strongest first, with the time they hold", () => {
		expect(planPlays(alone("earlyTempo"))).toEqual([
			{ play: "invade", when: "always", percent: 50 },
			{ play: "pit", when: "early", percent: 40 },
			{ play: "gank", when: "always", percent: 30 },
		]);
		expect(planPlays(alone("siege")).slice(0, 2)).toEqual([
			{ play: "poke", when: "always", percent: 40 },
			{ play: "engage", when: "from14", percent: -40 },
		]);
	});

	it("says nothing of a team without a plan", () => {
		expect(planPlays(alone(null))).toEqual([]);
	});
});

describe("J2 · who imposes his play (plan 08)", () => {
	it("two equal plans leave the chance and the rate as they were", () => {
		fc.assert(
			fc.property(fc.integer({ min: 0, max: 10_000 }), weight, (chance, w) => {
				expect(imposed(chance, w, w)).toBe(chance);
				expect(jointWeight(w, w)).toBe(w);
			}),
		);
		expect(planPoints(10_000)).toBe(0);
	});

	it("the team that looks for the play more imposes it more, and the other side mirrors it", () => {
		fc.assert(
			fc.property(
				fc.integer({ min: 100, max: 9900 }),
				weight,
				weight,
				(chance, blue, red) => {
					const mine = imposed(chance, blue, red);
					if (blue > red) expect(mine).toBeGreaterThanOrEqual(chance);
					if (blue < red) expect(mine).toBeLessThanOrEqual(chance);
					const mirrored = 10_000 - imposed(10_000 - chance, red, blue);
					expect(abs(mine - mirrored)).toBeLessThanOrEqual(1);
				},
			),
		);
	});

	it("what the state gives still counts: a side sure to impose it does", () => {
		expect(imposed(10_000, 5000, 15_000)).toBe(10_000);
		expect(imposed(0, 15_000, 5000)).toBe(0);
	});

	it("the points of a weight are the logarithm of its odds within 4 %", () => {
		const spread = 400_000 / 0.155;
		for (const [w, log] of [
			[5000, -0.693147],
			[6000, -0.510826],
			[8000, -0.223144],
			[12_000, 0.182322],
			[14_000, 0.336472],
			[15_000, 0.405465],
		] as const)
			expect((planPoints(w) / (spread * log) - 1) ** 2).toBeLessThan(0.04 ** 2);
	});
});

/** Plays the plans only share out between the teams, at the same rate. */
const SHARE_ONLY: ReadonlySet<Play> = new Set([
	"engage",
	"sidePush",
	"midPush",
	"pit",
]);

describe("the plans keep the totals of the pros (plan 45, #355)", () => {
	const plans = proLines().lines.flatMap(({ sides }) => [
		gamePlan(sides.blue),
		gamePlan(sides.red),
	]);

	it.each(PLAYS.filter((play) => !SHARE_ONLY.has(play)))(
		"%s: the pro teams weigh it 95 to 105 on average",
		(play) => {
			for (const phase of PHASES) {
				const mean =
					plans.reduce((sum, plan) => sum + plan[play][phase], 0) /
					plans.length;
				expect(mean / 100, `${play} ${phase}`).toBeGreaterThanOrEqual(95);
				expect(mean / 100, `${play} ${phase}`).toBeLessThanOrEqual(105);
			}
		},
	);
});
