import { describe, expect, it } from "vitest";
import { rules } from "../content/data";
import sieges from "../content/real/pro-base.json";
import towers from "../content/real/pro-towers.json";
import { createRng } from "../rng/streams";
import { lazy } from "../test/lazy";
import { reach } from "./contests/reach";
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
	it("an even team takes as many per minute a lane stands exposed as the pros", () => {
		const runs = 4000;
		let turrets = 0;
		for (const seed of seeds(runs)) {
			const events = push.resolve(exposed(seed), createRng(seed), 5);
			turrets += events.filter(
				(e) => e.side === "blue" && e.kind === "tower" && e.tier === 3,
			).length;
		}
		const [taken = 0, seconds = 0] = [0, 1].map((i) =>
			sieges.baseWithoutReach.turrets.reduce((sum, n) => sum + (n[i] ?? 0), 0),
		);
		const pro = (taken * 60) / seconds;
		const exposedMinutes = runs * LANES.length;
		expect(
			(turrets / exposedMinutes - pro) ** 2,
			`${turrets / exposedMinutes} against ${pro}`,
		).toBeLessThanOrEqual((16 * pro) / exposedMinutes);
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

	it("a push takes it only in a minute its side goes for it, and goes on to its inhibitor as often as the pros without a won fight", () => {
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
		const [followed, all] = towers.baseTurretChain.alone as [number, number];
		const pro = followed / all;
		expect(turrets).toBeGreaterThan(100);
		expect(
			(inhibitors / turrets - pro) ** 2,
			`${inhibitors / turrets} against ${pro}`,
		).toBeLessThanOrEqual((16 * pro * (1 - pro)) / turrets);
		expect(taken(false)).toEqual([]);
	});
});
