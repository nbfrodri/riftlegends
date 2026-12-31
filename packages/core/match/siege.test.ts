import type { MatchEvent, Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { CONTEST_IDS, SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { lazy } from "../test/lazy";
import { objectiveBonuses } from "./contests/objectives";
import { POKE_CONTEST, SIDE_PRESSURE_CONTEST } from "./contests/siege";
import { plateWorth } from "./fixtures/plate-gold";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { gameSecond } from "./player-state";
import { pitPriority } from "./siege-priority";
import {
	applyEvents,
	createMatch,
	LANES,
	type Lane,
	type MatchState,
	other,
} from "./state";

// Plan 45, E3 (#1397): sieges (`siege`) take plates of a standing lane tower
// from 15:00, on side pressure (stream 43) or as a poke before a living
// objective (stream 41), and give their lane priority over the pit next to
// it for the rest of the next minute.

// 120 games in four parts of 30. Each test reads only its own part, so no
// test plays the whole sample: one test of 120 games took 3.4 s idle and went
// past 5 s with the CPU busy.
const PARTS = [0, 1, 2, 3];
const PART = 30;
const parts = PARTS.map((part) =>
	lazy(() =>
		Array.from({ length: PART }, (_, index) =>
			playMatch(matchSetup({ seed: part * PART + index }), MATCH_CONTESTS),
		),
	),
);
const gamesOf = (part: number) => parts[part]?.() ?? [];
const laneOf = (zone: string) => zone.slice("lane-".length) as Lane;

describe("V13 · sieges", () => {
	it.each(PARTS)(
		"take one to four plates of a lane tower, paid at their worth then (#2270), with a cause; before 15:00, of an outer one (#2028) (part %i)",
		(part) => {
			let sieges = 0;
			for (const { events } of gamesOf(part)) {
				for (const e of events) {
					if (e.kind !== "siege") continue;
					sieges++;
					if (gameSecond(e.minute, e.second) < 15 * 60) expect(e.tier).toBe(1);
					expect(LANES).toContain(laneOf(e.zone));
					expect([1, 2, 3]).toContain(e.tier);
					const taken = e.plates?.[e.side] ?? 0;
					expect(taken).toBeGreaterThanOrEqual(1);
					expect(taken).toBeLessThanOrEqual(4);
					expect(e.plates?.[other(e.side)]).toBe(0);
					expect(e.gold[e.side]).toBe(
						taken * plateWorth(e.tier ?? 0, gameSecond(e.minute, e.second)),
					);
					expect(e.kills).toHaveLength(0);
					expect(e.causes.some((c) => c.points !== 0)).toBe(true);
				}
			}
			expect(sieges).toBeGreaterThan(100);
		},
	);

	it.each(PARTS)(
		"leave each tower at least its last plate, which falls with it (part %i)",
		(part) => {
			for (const { events } of gamesOf(part)) {
				// Count by tier: the tower a siege or a fall is of.
				const taken = new Map<string, number>();
				for (const e of events) {
					if (e.kind !== "siege" && e.kind !== "tower") continue;
					if (e.tier === undefined || e.tier > 3) continue;
					const key = `${e.side}-${e.zone}-${e.tier}`;
					const plates = e.plates?.[e.side] ?? 0;
					const total = (taken.get(key) ?? 0) + plates;
					taken.set(key, total);
					if (e.kind === "siege") expect(total).toBeLessThanOrEqual(4);
				}
			}
		},
	);

	// A push resolved earlier in the minute may fell a tower at a later
	// second: the siege before it is of that tower, which still stands, and
	// takes none of its plates, all paid with its fall (#1588). In seed 4, a
	// siege at 17:07 took plates of red's bot inner tower while its outer one
	// fell at 17:11.
	it.each(PARTS)(
		"siege the tower standing at their second (part %i, #1588)",
		(part) => {
			for (const { events } of gamesOf(part)) {
				events.forEach((e, i) => {
					if (e.kind !== "siege") return;
					const down = events
						.slice(0, i)
						.filter(
							(t) =>
								t.kind === "tower" &&
								t.side === e.side &&
								t.zone === e.zone &&
								(t.tier ?? 4) <= 3,
						).length;
					expect(e.tier, `${e.minute}:${e.second} ${e.zone}`).toBe(down + 1);
				});
			}
		},
	);

	it.each(PARTS)("vary in number between games (part %i)", (part) => {
		const counts = new Set(
			gamesOf(part).map(
				({ events }) => events.filter((e) => e.kind === "siege").length,
			),
		);
		expect(counts.size).toBeGreaterThanOrEqual(5);
	});
});

/** Minute 20 of seed 5, with `change` on top. */
const late = (change: Partial<MatchState> = {}): MatchState => ({
	...createMatch(matchSetup({ seed: 5 })),
	minute: 20,
	...change,
});
const resolveAll = (
	contest: typeof SIDE_PRESSURE_CONTEST,
	state: MatchState,
	seeds = 400,
) =>
	Array.from({ length: seeds }, (_, seed) =>
		contest.resolve(
			state,
			createRng(deriveSeed(seed, SCOPES.match, 1, state.minute, contest.id)),
			30,
		),
	).flat();

describe("V13 · nothing to siege", () => {
	it("a tower with one plate left, or none standing, is not sieged", () => {
		const bare = (side: Side) => {
			const s = late()[side];
			return {
				...s,
				towers: { top: 3, mid: 0, bot: 1 },
				// Fallen one a minute from 1:00, long before the minute played.
				towerSeconds: { top: [60, 120, 180], mid: [], bot: [60] },
				plates: { top: 0, mid: 4, bot: 4 },
			};
		};
		const state = late({ blue: bare("blue"), red: bare("red") });
		expect(resolveAll(SIDE_PRESSURE_CONTEST, state)).toEqual([]);
		expect(resolveAll(POKE_CONTEST, state)).toEqual([]);
	});

	it("with nobody up on either side there is no siege", () => {
		const down = (side: Side) => {
			const s = late()[side];
			const players = Object.fromEntries(
				Object.entries(s.players).map(([role, p]) => [
					role,
					{ ...p, respawnAt: 99_999 },
				]),
			) as typeof s.players;
			return { ...s, players };
		};
		const state = late({ blue: down("blue"), red: down("red") });
		expect(resolveAll(SIDE_PRESSURE_CONTEST, state)).toEqual([]);
	});

	it("before 15:00 the plates fall on their own (`early-plates`, #2028)", () => {
		expect(SIDE_PRESSURE_CONTEST.due(late({ minute: 15 }))).toBe(false);
		expect(SIDE_PRESSURE_CONTEST.due(late({ minute: 16 }))).toBe(true);
	});

	it("a poke comes only next to a pit with its objective up", () => {
		const gone = (state: MatchState): MatchState => ({
			...state,
			objectives: {
				...state.objectives,
				dragon: 99_999,
				baron: 99_999,
				elder: 99_999,
			},
			blue: { ...state.blue, heralds: 1 },
		});
		expect(resolveAll(POKE_CONTEST, gone(late()))).toEqual([]);
		// Only the dragon up: the poke is in bot or mid.
		const dragon = {
			...gone(late()),
			objectives: { ...gone(late()).objectives, dragon: 0 },
		};
		const pokes = resolveAll(POKE_CONTEST, dragon);
		expect(pokes.length).toBeGreaterThan(20);
		for (const e of pokes) expect(["lane-bot", "lane-mid"]).toContain(e.zone);
	});
});

describe("the siege rate counts the lanes with a tower up at its second (#1588)", () => {
	const tower = (side: Side, lane: Lane, tier: number, second: number) =>
		({
			kind: "tower",
			side,
			zone: `lane-${lane}`,
			tier,
			minute: second < 60 ? 20 : 19,
			second: second % 60,
			game: 1,
			kills: [],
			gold: { blue: 0, red: 0 },
			causes: [],
			chance: 5000,
		}) as MatchEvent;
	const bare = (side: Side, lanes: readonly Lane[]) =>
		lanes.flatMap((lane) =>
			[1, 2, 3].map((tier) => tower(side, lane, tier, 60)),
		);
	/**
	 * Minute 20: red's mid towers all stand and every other lane tower has
	 * fallen, blue's third top one at second `fell` of the minute. A tower
	 * event's side is the one that takes it.
	 */
	const at20 = (fell: number): MatchState =>
		applyEvents(late(), [
			...bare("blue", ["top", "bot"]),
			...bare("red", ["mid", "bot"]),
			tower("red", "top", 1, 60),
			tower("red", "top", 2, 60),
			tower("red", "top", 3, fell),
		]);
	const sieges = (state: MatchState) =>
		resolveAll(SIDE_PRESSURE_CONTEST, state, 2000).length;

	it("a lane whose last tower falls later in the minute still counts", () => {
		expect(sieges(at20(50))).toBeGreaterThan(sieges(at20(10)));
	});
});

describe("sieges are their own contests", () => {
	it("draw from streams 41 (poke) and 43 (side pressure)", () => {
		expect(POKE_CONTEST.id).toBe(CONTEST_IDS.poke);
		expect(SIDE_PRESSURE_CONTEST.id).toBe(CONTEST_IDS.sidePressure);
		expect(CONTEST_IDS.poke).toBe(41);
		expect(CONTEST_IDS.sidePressure).toBe(43);
		const ids = MATCH_CONTESTS.map((c) => c.id);
		expect(ids).toContain(41);
		expect(ids).toContain(43);
	});
});

describe("a siege gives its lane priority over the pit next to it", () => {
	const siegeIn = (zone: "lane-bot" | "lane-top", minute: number) => ({
		game: 1,
		minute,
		kind: "siege" as const,
		side: "blue" as const,
		zone,
		tier: 1 as const,
		second: 20,
		kills: [],
		plates: { blue: 1, red: 0 },
		gold: { blue: 120, red: 0 },
		chance: 5000,
		causes: [],
	});

	it("for the rest of its minute and the next one, only for its side", () => {
		const state = applyEvents(late(), [siegeIn("lane-bot", 20)]);
		expect(
			pitPriority(state.sieges, "dragon", "blue", gameSecond(20, 40)),
		).toBe(true);
		expect(
			pitPriority(state.sieges, "dragon", "blue", gameSecond(21, 59)),
		).toBe(true);
		expect(pitPriority(state.sieges, "dragon", "blue", gameSecond(22, 0))).toBe(
			false,
		);
		expect(pitPriority(state.sieges, "dragon", "red", gameSecond(20, 40))).toBe(
			false,
		);
		// The bot lane is not next to the baron pit.
		expect(pitPriority(state.sieges, "baron", "blue", gameSecond(20, 40))).toBe(
			false,
		);
	});

	it("the plates of the laning phase, before 14:00, give none (#2028)", () => {
		const held = (minute: number) =>
			pitPriority(
				applyEvents(late(), [siegeIn("lane-bot", minute)]).sieges,
				"dragon",
				"blue",
				gameSecond(minute, 40),
			);
		expect([7, 14].map(held)).toEqual([false, false]);
		expect([15, 16].map(held)).toEqual([true, true]);
	});

	it("adds the siege's lane pressure to its side in the pit's objective", () => {
		const before = { ...late(), minute: 21 };
		const after = {
			...applyEvents(late(), [siegeIn("lane-bot", 20)]),
			minute: 21,
		};
		const pressure = (state: MatchState) =>
			objectiveBonuses(state, "dragon", gameSecond(21, 10)).blue.find(
				(c) => c.key === "lanePressure",
			)?.points ?? 0;
		expect(pressure(before)).toBe(0);
		expect(pressure(after)).toBeGreaterThan(0);
	});
});
