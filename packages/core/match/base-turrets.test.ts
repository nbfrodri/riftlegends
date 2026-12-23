import { describe, expect, it } from "vitest";
import { rules } from "../content/data";
import sieges from "../content/real/pro-base.json";
import { createRng } from "../rng/streams";
import { lazy } from "../test/lazy";
import { reach } from "./contests/reach";
import { baseTurretChance } from "./contests/siege-chances";
import { STRUCTURE_CONTESTS } from "./contests/structures";
import { withBaron } from "./fixtures/baron";
import { defended } from "./fixtures/defended";
import { matchSetup } from "./fixtures/setup";
import { gameSecond } from "./player-state";
import { createMatch, LANES, type MatchState } from "./state";

// #1848: a push can take a base turret without the permission to go for an
// inhibitor. Without the reach of a push (few defenders up or the baron's
// buff) the pros still take one now and then.

const MINUTE = 30;
const AT = gameSecond(MINUTE, 30);
const [push] = STRUCTURE_CONTESTS as [(typeof STRUCTURE_CONTESTS)[number]];

const base = lazy(() => createMatch(matchSetup()));

/** Red with its three lanes open and `alive` players up, in the match of `seed`. */
const exposed = (
	seed: number,
	{ alive = 5, minute = MINUTE } = {},
): MatchState => {
	const state = base();
	return defended(
		{
			...state,
			context: { ...state.context, seed },
			minute,
			red: { ...state.red, towers: { top: 2, mid: 2, bot: 2 } },
		},
		alive,
		gameSecond(minute + 1, 0),
	);
};

const seeds = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

describe("#1848 · base turrets without the reach of a push", () => {
	/** Red with only `open` of its lanes open, in the match of `seed`. */
	const withOpen = (seed: number, open: number): MatchState => {
		const state = exposed(seed);
		const towers = {
			top: 2,
			mid: open > 1 ? 2 : 1,
			bot: open > 2 ? 2 : 1,
		} as const;
		return { ...state, red: { ...state.red, towers } };
	};

	it("an even team goes for them more often with more lanes open, as the pros take them (#1951)", () => {
		const runs = 4000;
		const pros = sieges.baseWithoutReach.turrets.map(
			([taken = 0, seconds = 1]) => (taken * 60) / seconds,
		);
		const shares = [1, 2, 3].map((open) => {
			const goes = seeds(runs).filter(
				(seed) => reach(withOpen(seed, open), "blue", AT).base,
			).length;
			const chance = baseTurretChance(open) / 10_000;
			expect(
				(goes / runs - chance) ** 2,
				`${goes / runs} against ${chance}`,
			).toBeLessThanOrEqual((16 * chance) / runs);
			return goes / runs;
		});
		// Each lane exposed falls twice as often a minute with two open as with
		// one, and three times with three. A try is not a take.
		shares.forEach((share, i) => {
			expect(share).toBeGreaterThan(pros[i] as number);
			expect(share).toBeGreaterThan(shares[i - 1] ?? 0);
		});
		expect(baseTurretChance(0)).toBe(0);
	});

	it("goes for it in some minutes, the same each time it is asked in one", () => {
		const goes = seeds(200).map((seed) => {
			const state = exposed(seed);
			const { base, pressing } = reach(state, "blue", AT);
			expect(pressing).toBe(false);
			expect(reach(state, "blue", AT + 20).base).toBe(base);
			return base;
		});
		expect(new Set(goes).size).toBe(2);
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

	it("a push takes it only in a minute its side goes for it, and goes on to its inhibitor as often as the pros without reach (#1951)", () => {
		const taken = (goes: boolean) =>
			seeds(200)
				.map((seed) => exposed(seed))
				.filter((state) => reach(state, "blue", AT).base === goes)
				.flatMap((state) =>
					// Its own streams for each match, so no two draw alike.
					seeds(20).flatMap((i) =>
						push.resolve(state, createRng(state.context.seed * 100 + i), 5),
					),
				)
				.filter((e) => e.side === "blue");
		const going = taken(true);
		const turrets = going.filter((e) => e.kind === "tower").length;
		const inhibitors = going.filter((e) => e.kind === "inhibitor").length;
		const [followed, all] = sieges.baseWithoutReach.followed as [
			number,
			number,
		];
		const pro = followed / all;
		expect(turrets).toBeGreaterThan(100);
		expect(
			(inhibitors / turrets - pro) ** 2,
			`${inhibitors / turrets} against ${pro}`,
		).toBeLessThanOrEqual((16 * pro * (1 - pro)) / turrets);
		expect(taken(false)).toEqual([]);
		// It says why they fell: no baron and no numbers, only open lanes.
		for (const { causes } of going)
			expect(causes).toContainEqual({ key: "openLanes", points: 0 });
	});
});
