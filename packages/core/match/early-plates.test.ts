import type { MatchEvent, Side } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import pro from "../content/real/pro-plates.json";
import { idiv } from "../math/int";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { lazy } from "../test/lazy";
import {
	EARLY_PLATE_CONTESTS,
	groupChance,
	groupSizes,
} from "./contests/early-plates";
import { edge, outcome } from "./contests/edge";
import { SIEGE_CONTESTS, siegeCauses } from "./contests/siege";
import { plateWorth } from "./fixtures/plate-gold";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { gameSecond } from "./player-state";
import {
	applyEvents,
	createMatch,
	LANES,
	type Lane,
	type MatchState,
	other,
} from "./state";

// #2028: from 2:00 to 15:00 the plates of the outer towers fall in groups at
// the pros' pace, by the minute, the plates already off and the lane, and the
// one that takes the last plate fells the tower.

const LATE = 15 * 60;
const secondOf = (e: MatchEvent) => gameSecond(e.minute, e.second);
const laneOf = (zone: string) => zone.slice("lane-".length) as Lane;

// 60 games in four parts of 15; each test reads only its own part.
const PARTS = [0, 1, 2, 3];
const PART = 15;
const parts = PARTS.map((part) =>
	lazy(() =>
		Array.from({ length: PART }, (_, index) =>
			playMatch(matchSetup({ seed: part * PART + index }), MATCH_CONTESTS),
		),
	),
);
const gamesOf = (part: number) => parts[part]?.() ?? [];
const early = (events: readonly MatchEvent[]) =>
	events.filter((e) => e.plates && secondOf(e) < LATE);

/** Minute `minute` of seed 5 with `plates` off red's and blue's outer towers. */
const stateAt = (minute: number, plates = 0): MatchState => {
	const state = createMatch(matchSetup({ seed: 5 }));
	const off = { top: plates, mid: plates, bot: plates };
	return {
		...state,
		minute,
		blue: { ...state.blue, plates: off },
		red: { ...state.red, plates: off },
	};
};
const contestOf = (lane: Lane) =>
	EARLY_PLATE_CONTESTS[LANES.indexOf(lane)] as (typeof EARLY_PLATE_CONTESTS)[0];
const resolveMany = (state: MatchState, lane: Lane, seeds: number) =>
	Array.from({ length: seeds }, (_, seed) => {
		const contest = contestOf(lane);
		return contest.resolve(
			state,
			createRng(deriveSeed(seed, SCOPES.match, 1, state.minute, contest.id)),
			30,
		);
	}).flat();

describe("how often a group of plates falls (#2028)", () => {
	const spans = [3, 6, 9, 12, 15];

	it("is the pros' groups for each minute a tower stood, by span, plates off and lane", () => {
		for (const [key, lanes] of [
			["side", ["top", "bot"]],
			["mid", ["mid"]],
		] as const)
			for (const lane of lanes)
				for (const [span, minute] of spans.entries())
					for (const off of [0, 1, 2, 3, 4]) {
						const [groups = 0, seconds = 0] = pro[key].rate[span]?.[off] ?? [];
						expect(groupChance(lane, gameSecond(minute, 0), off)).toBe(
							seconds === 0 ? 0 : idiv(groups * 60 * 10_000, seconds),
						);
					}
	});

	it("a mid tower with plates off loses more far less often than one of a side lane", () => {
		for (const off of [1, 2, 3])
			expect(groupChance("mid", 12 * 60, off)).toBeLessThan(
				groupChance("top", 12 * 60, off),
			);
	});

	it("whenever a group can fall there are plates for it to take, never more than are left", async () => {
		await fc.assert(
			fc.property(
				fc.constantFrom(...LANES),
				fc.integer({ min: 2 * 60, max: LATE - 1 }),
				fc.integer({ min: 0, max: 4 }),
				(lane, at, off) => {
					const sizes = groupSizes(lane, at, off);
					expect(sizes).toHaveLength(5 - off);
					if (groupChance(lane, at, off) > 0)
						expect(sizes.some((n) => n > 0)).toBe(true);
				},
			),
		);
	});

	// Both towers of the lane stand alike, so a group falls twice as often as at
	// one: 10,000 draws leave it within 4 standard errors.
	it.each([
		["a tower with a plate off, from 12:00", 13, 1, 10_000],
		["one with its last plate, before 14:00", 14, 4, 10_000],
		// The other 144 of the pros' 2,138 falls in 10,000 games come after a
		// won fight, which has its own window.
		["one with its last plate, from 14:00", 15, 4, 10_000 - 673],
	])("gives its pace to %s, whoever wins the lane", (_, minute, off, kept) => {
		const N = 10_000;
		const lane = "top";
		const pace = 2 * groupChance(lane, gameSecond(minute, 0), off);
		const chance = (pace * kept) / 10_000 / 10_000;
		const gap = resolveMany(stateAt(minute, off), lane, N).length / N - chance;
		expect(gap * gap).toBeLessThan((16 * chance * (1 - chance)) / N);
	});
});

describe("who takes the plates (#2028)", () => {
	it.each(LANES)(
		"wins the lane contest of %s before 14:00 and a siege's from it, with its chance and causes",
		(lane) => {
			const told = (minute: number, side: Side) => {
				const state = stateAt(minute, 1);
				const at = gameSecond(minute, 30);
				const siege = (of: Side) => siegeCauses(state, of, "sidePressure");
				const result =
					minute < 15
						? edge(state, "lane", {}, lane, at)
						: edge(
								state,
								"siege",
								{ blue: siege("blue"), red: siege("red") },
								undefined,
								at,
							);
				const { chance, causes } = outcome(result, side);
				return { chance, causes };
			};
			for (const minute of [10, 15]) {
				const events = resolveMany(stateAt(minute, 1), lane, 600);
				expect(new Set(events.map(({ side }) => side)).size).toBe(2);
				for (const { side, chance, causes } of events)
					expect({ chance, causes }).toEqual(told(minute, side));
			}
			expect(told(10, "blue")).not.toEqual(told(15, "blue"));
		},
	);

	it("with nobody of the lane up on either side there is none", () => {
		const down = (side: MatchState[Side]) => ({
			...side,
			players: Object.fromEntries(
				Object.entries(side.players).map(([role, p]) => [
					role,
					{ ...p, respawnAt: 99_999 },
				]),
			) as typeof side.players,
		});
		const state = stateAt(12, 1);
		const empty = { ...state, blue: down(state.blue), red: down(state.red) };
		expect(resolveMany(empty, "top", 300)).toEqual([]);
	});

	it("a tower that has fallen, or falls later in the minute, loses none", () => {
		const fallen = (second: number): MatchState => {
			const state = stateAt(12, 1);
			const lose = (side: MatchState[Side]) => ({
				...side,
				towers: { ...side.towers, top: 1 },
				towerSeconds: { ...side.towerSeconds, top: [second] },
			});
			return { ...state, blue: lose(state.blue), red: lose(state.red) };
		};
		expect(resolveMany(fallen(600), "top", 300)).toEqual([]);
		expect(resolveMany(fallen(gameSecond(12, 50)), "top", 300)).toEqual([]);
	});
});

describe("the plate that fells the tower (#2028)", () => {
	it("is its fifth, from 0 to 4 off: the tower falls with what it had left and pays the rest", () => {
		// 14:30: 90 a plate (#2270).
		const worth = plateWorth(1, gameSecond(15, 30));
		expect(worth).toBe(90);
		for (const off of [0, 1, 2, 3, 4]) {
			const events = resolveMany(stateAt(15, off), "bot", 2000);
			const falls = events.filter((e) => e.kind === "tower");
			expect(falls.length).toBeGreaterThan(0);
			for (const e of falls) {
				expect(e.tier).toBe(1);
				expect(e.plates?.[e.side]).toBe(5 - off);
				expect(e.gold[e.side]).toBe(250 + (5 - off) * worth);
			}
			for (const e of events) {
				if (e.kind === "tower") continue;
				expect(e.kind).toBe("siege");
				const taken = e.plates?.[e.side] ?? 0;
				expect(taken).toBeGreaterThan(0);
				expect(off + taken).toBeLessThan(5);
				expect(e.gold[e.side]).toBe(taken * worth);
			}
		}
	});

	it.each(PARTS)(
		"over whole games, an outer tower lost before 15:00 paid its 250 and each plate at its worth between its plates and its fall (part %i)",
		(part) => {
			for (const { events } of gamesOf(part)) {
				const paid = new Map<string, number>();
				const plates = new Map<string, number>();
				for (const e of early(events)) {
					const key = `${e.side}-${e.zone}`;
					const worth = plateWorth(1, secondOf(e));
					const taken = (e.plates?.[e.side] ?? 0) * worth;
					plates.set(key, (plates.get(key) ?? 0) + taken);
					const gold = e.gold[e.side] - (e.firstTower ?? 0);
					const total = (paid.get(key) ?? 0) + gold;
					paid.set(key, total);
					if (e.kind === "tower" && e.tier === 1) {
						expect(total).toBe(250 + (plates.get(key) ?? 0));
						paid.set(key, 0);
						plates.set(key, 0);
					}
				}
			}
		},
	);
});

describe("the plates of a game before 15:00 (#2028)", () => {
	it.each(PARTS)(
		"come from 2:00, of a standing outer tower, with no spell or ultimate of their own, and the lanes themselves take none (part %i)",
		(part) => {
			let towers = 0;
			for (const { events } of gamesOf(part)) {
				let state = createMatch(matchSetup());
				for (const e of events) {
					if (e.kind === "lane") expect(e.plates).toBeUndefined();
					if (e.plates && secondOf(e) < LATE && e.kind === "siege") {
						expect(secondOf(e)).toBeGreaterThanOrEqual(2 * 60);
						expect(state[other(e.side)].towers[laneOf(e.zone)]).toBe(0);
						expect(e.tier).toBe(1);
						// The sieges from 15:00 do use some.
						expect(e).not.toHaveProperty("spent");
					}
					if (e.kind === "tower" && secondOf(e) < LATE) towers++;
					state = applyEvents({ ...state, minute: e.minute }, [e]);
				}
			}
			// The pros' 0.46 a game would be some 7 in 15 games.
			expect(towers).toBeGreaterThan(0);
		},
	);

	it("are the same for the same seed", () => {
		const setup = matchSetup({ seed: 77 });
		expect(playMatch(setup, MATCH_CONTESTS).events).toEqual(
			playMatch(setup, MATCH_CONTESTS).events,
		);
	});

	it("are theirs alone: the pushes and the other sieges start at 15:00", () => {
		const due = (minute: number) =>
			SIEGE_CONTESTS.map((contest) => contest.due(stateAt(minute)));
		expect(due(15)).toEqual([false, false]);
		expect(due(16)).toEqual([true, true]);
		const early = (minute: number) =>
			EARLY_PLATE_CONTESTS.map((contest) => contest.due(stateAt(minute)));
		expect([2, 3, 15, 16].map(early)).toEqual([
			[false, false, false],
			[true, true, true],
			[true, true, true],
			[false, false, false],
		]);
	});
});
