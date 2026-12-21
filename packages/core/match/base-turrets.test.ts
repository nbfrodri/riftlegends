import { describe, expect, it } from "vitest";
import { rules } from "../content/data";
import towers from "../content/real/pro-towers.json";
import { createRng } from "../rng/streams";
import { baseTurretChance, reach } from "./contests/reach";
import { STRUCTURE_CONTESTS } from "./contests/structures";
import { withBaron } from "./fixtures/baron";
import { defended } from "./fixtures/defended";
import { matchSetup } from "./fixtures/setup";
import { gameSecond } from "./player-state";
import { createMatch, type MatchState } from "./state";
import { effectiveHealth } from "./turrets";

// #1848: a base turret can fall without the permission to take its
// inhibitor. Without the reach of a push (few defenders up or the baron's
// buff) the pros still take one now and then, next to the outer towers.

const SCALE = 10_000;
const MINUTE = 30;
const AT = gameSecond(MINUTE, 30);
const [push] = STRUCTURE_CONTESTS as [(typeof STRUCTURE_CONTESTS)[number]];

/** Red with its three lanes open and `alive` players up. */
const exposed = (
	seed: number,
	{ alive = 5, minute = MINUTE } = {},
): MatchState => {
	const state = createMatch(matchSetup({ seed }));
	return defended(
		{
			...state,
			minute,
			red: { ...state.red, towers: { top: 2, mid: 2, bot: 2 } },
		},
		alive,
		gameSecond(minute + 1, 0),
	);
};

const seeds = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

describe("#1848 · base turrets without the reach of a push", () => {
	it("a side goes for one as often as the pros take one next to an outer tower, whose push falls more easily", () => {
		const { turrets, seconds } = towers.baseWithoutReach;
		// Minute 26 opens the span from 25:00.
		for (const [minute, span] of [
			[26, 2],
			[31, 3],
			[40, 4],
		] as const) {
			const [falls, exposed] = towers.laneTowers.outer[span] as [
				number,
				number,
			];
			const start = gameSecond(minute, 0);
			const tougher = effectiveHealth(3, start) / effectiveHealth(1, start);
			const pro = (turrets / seconds / (falls / exposed)) * tougher;
			expect(baseTurretChance(minute) / SCALE).toBeCloseTo(pro, 3);
		}
	});

	it("goes for it in a share of the sides near its chance, the same each time it is asked in a minute", () => {
		const runs = 2000;
		const goes = seeds(runs).filter((seed) => {
			const state = exposed(seed);
			const { base, pressing } = reach(state, "blue", AT);
			expect(pressing).toBe(false);
			expect(reach(state, "blue", AT + 20).base).toBe(base);
			return base;
		}).length;
		const chance = baseTurretChance(MINUTE) / SCALE;
		expect((goes / runs - chance) ** 2).toBeLessThanOrEqual(
			(16 * chance * (1 - chance)) / runs,
		);
	});

	it("with the reach of a push, a base turret falls only when the side presses its inhibitor", () => {
		// One lane open: the side does not press in every minute.
		const oneOpen = (state: MatchState) => ({
			...state,
			red: { ...state.red, towers: { top: 2, mid: 1, bot: 1 } },
		});
		const reaches = seeds(60).flatMap((seed) => [
			reach(oneOpen(exposed(seed, { alive: 1 })), "blue", AT),
			reach(oneOpen(withBaron(exposed(seed), MINUTE + 3)), "blue", AT),
		]);
		expect(new Set(reaches.map(({ base }) => base)).size).toBe(2);
		for (const { base, pressing } of reaches) expect(base).toBe(pressing);
	});

	it("never before the base can fall, nor once an inhibitor is down without pressing the next", () => {
		const early = rules.conversion.nexusFrom - 1;
		for (const seed of seeds(200)) {
			const state = exposed(seed, { minute: early });
			expect(reach(state, "blue", gameSecond(early, 30)).base).toBe(false);
			const open = exposed(seed);
			const down = {
				...open,
				red: {
					...open.red,
					towers: { top: 3, mid: 2, bot: 2 },
					inhibitors: { top: gameSecond(MINUTE + 3, 0), mid: 0, bot: 0 },
				},
			};
			const { base, pressing } = reach(down, "blue", AT);
			expect(base).toBe(pressing);
		}
	});

	it("a push takes it in a minute its side goes for it, and leaves its inhibitor standing", () => {
		const taken = (goes: boolean) =>
			seeds(200)
				.map((seed) => exposed(seed))
				.filter((state) => reach(state, "blue", AT).base === goes)
				.flatMap((state) =>
					seeds(10).flatMap((i) => push.resolve(state, createRng(i), 5)),
				)
				.filter((e) => e.side === "blue");
		const going = taken(true);
		expect(going.some((e) => e.kind === "tower" && e.tier === 3)).toBe(true);
		expect(going.some((e) => e.kind === "inhibitor")).toBe(false);
		expect(taken(false)).toEqual([]);
	});
});
