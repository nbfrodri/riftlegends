import type { Drake, MatchEvent } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import timelines from "../content/real/timelines.json";
import { CONTEST_IDS } from "../rng/scopes";
import { lazy } from "../test/lazy";
import { type Contest, windowSecond } from "./contests/contest";
import {
	dragonChance,
	OBJECTIVE_CONTESTS,
	objectiveUp,
	UNFORCED_DRAGON,
} from "./contests/objectives";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { playMinute } from "./loop";
import { chanceWithin } from "./minute-chance";
import {
	applyEvents,
	createMatch,
	inhibitorDown,
	type MatchState,
	nexusTowersDown,
} from "./state";

// Objectives and inhibitors spawn, respawn and leave at their exact second of
// the patch, not a minute early (plan 35, #904). Minute `m` of the game runs
// from second (m − 1) × 60: the dragon at 5:00 is second 0 of minute 6.

const { rules } = fictionalMatchContent;
const base = lazy(() => createMatch(matchSetup()));
const at = (minute: number, second: number) => (minute - 1) * 60 + second;
const inMinute = (minute: number, state = base()): MatchState => ({
	...state,
	minute,
});

const contestOf = (id: number): Contest => {
	const found = OBJECTIVE_CONTESTS.find((contest) => contest.id === id);
	if (!found) throw new Error(`No objective contest ${id}`);
	return found;
};
const dragon = contestOf(CONTEST_IDS.dragon);
const herald = contestOf(CONTEST_IDS.herald);
const baron = contestOf(CONTEST_IDS.baron);
const grub = contestOf(CONTEST_IDS.grub);
const elder = contestOf(CONTEST_IDS.elder);

/** `kind` taken by blue at `second` of `minute`. */
const taken = (
	kind: MatchEvent["kind"],
	minute: number,
	second: number,
	zone: MatchEvent["zone"] = kind === "dragon" ? "dragon-pit" : "baron-pit",
): MatchEvent => ({
	game: 1,
	minute,
	second,
	kind,
	side: "blue",
	zone,
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
	...(kind === "tower" ? { tier: 4 as const } : {}),
	...(kind === "dragon" ? { drake: "ocean" as const } : {}),
});

describe("objectives at their exact second (#904)", () => {
	it("the rules: the herald leaves at 19:45 and never respawns", () => {
		expect(rules.objectives.herald).toEqual({ first: 900, despawn: 1185 });
		expect(rules.objectives.grub).toEqual({ first: 480, despawn: 885 });
	});

	it("O1 · each objective is contested from the minute of its spawn, not the one before", () => {
		const firsts: [Contest, number][] = [
			[dragon, 6],
			[grub, 9],
			[herald, 16],
			[baron, 21],
		];
		for (const [contest, minute] of firsts) {
			expect(contest.due(inMinute(minute - 1))).toBe(false);
			expect(contest.due(inMinute(minute))).toBe(true);
			expect(contest.window?.(inMinute(minute))).toEqual([0, 60]);
		}
	});

	it("O4 · an attempt a second before the spawn does not take it", () => {
		expect(objectiveUp(inMinute(5), "dragon", at(5, 59))).toBe(false);
		expect(objectiveUp(inMinute(6), "dragon", at(6, 0))).toBe(true);
		expect(objectiveUp(inMinute(20), "baron", at(20, 59))).toBe(false);
		expect(objectiveUp(inMinute(21), "baron", at(21, 0))).toBe(true);
	});

	it("O2 · a dragon taken at 9:50 is back at 14:50, a baron taken at 22:10 at 28:10", () => {
		const drake = applyEvents(inMinute(10), [taken("dragon", 10, 50)]);
		expect(drake.objectives.dragon).toBe(at(15, 50));
		expect(objectiveUp(inMinute(15, drake), "dragon", at(15, 49))).toBe(false);
		expect(objectiveUp(inMinute(15, drake), "dragon", at(15, 50))).toBe(true);
		const nashor = applyEvents(inMinute(23), [taken("baron", 23, 10)]);
		expect(nashor.objectives.baron).toBe(at(29, 10));
		// Taken in the last second of a minute: back in the last one too.
		const late = applyEvents(inMinute(10), [taken("dragon", 10, 59)]);
		expect(late.objectives.dragon).toBe(at(15, 59));
	});

	it("O6 · a respawn within a minute gives its contest the rest of that minute", () => {
		const drake = applyEvents(inMinute(10), [taken("dragon", 10, 50)]);
		expect(dragon.due(inMinute(14, drake))).toBe(false);
		expect(dragon.due(inMinute(15, drake))).toBe(true);
		expect(dragon.window?.(inMinute(15, drake))).toEqual([50, 60]);
		expect(dragon.window?.(inMinute(16, drake))).toEqual([0, 60]);
	});

	it("O3 · grubs leave at 14:45 and the herald at 19:45, and the herald never comes back", () => {
		expect(grub.window?.(inMinute(15))).toEqual([0, 45]);
		expect(grub.due(inMinute(16))).toBe(false);
		expect(herald.window?.(inMinute(20))).toEqual([0, 45]);
		expect(herald.due(inMinute(21))).toBe(false);
		expect(objectiveUp(inMinute(20), "herald", at(20, 44))).toBe(true);
		expect(objectiveUp(inMinute(20), "herald", at(20, 45))).toBe(false);
		const once = applyEvents(inMinute(16), [taken("herald", 16, 5)]);
		for (let minute = 16; minute <= 20; minute++) {
			expect(herald.due(inMinute(minute, once))).toBe(false);
		}
	});

	it("O6 · the second is the same draw, rescaled into the window", () => {
		for (let second = 0; second < 60; second++) {
			expect(windowSecond(second, [0, 60])).toBe(second);
			expect(windowSecond(second, [30, 31])).toBe(30);
			const late = windowSecond(second, [50, 60]);
			expect(late).toBeGreaterThanOrEqual(50);
			expect(late).toBeLessThan(60);
		}
		expect(windowSecond(30, [0, 45])).toBe(22);
		expect(windowSecond(59, [0, 45])).toBe(44);
	});

	it("O6 · the loop plays a respawned dragon inside its window", () => {
		// Not every minute: a dragon is not always contested as it spawns (#1197).
		const drake = applyEvents(inMinute(10), [taken("dragon", 10, 50)]);
		let fell = 0;
		for (let seed = 0; seed < 200; seed++) {
			const state = {
				...inMinute(14, drake),
				context: { ...drake.context, seed },
			};
			const { events } = playMinute(state, [dragon]);
			const played = events.filter((e) => e.kind === "dragon");
			expect(played.length).toBeLessThanOrEqual(1);
			if (played[0]) {
				fell++;
				expect(played[0].second).toBeGreaterThanOrEqual(50);
			}
		}
		expect(fell).toBeGreaterThan(0);
	});

	it("O5b · an inhibitor is back five minutes after the second it fell", () => {
		const fell = applyEvents(inMinute(25), [
			taken("inhibitor", 25, 59, "lane-top"),
		]);
		expect(rules.inhibitorRespawn).toBe(300);
		expect(fell.red.inhibitors.top).toBe(at(30, 59));
		expect(inhibitorDown(fell.red, at(30, 58))).toBe(true);
		expect(inhibitorDown(fell.red, at(30, 59))).toBe(false);
	});

	it("a nexus tower is back three minutes after the second it fell", () => {
		const fell = applyEvents(inMinute(25), [
			taken("tower", 25, 40, "base-red"),
		]);
		expect(nexusTowersDown(fell.red, at(28, 39))).toBe(1);
		expect(nexusTowersDown(fell.red, at(28, 40))).toBe(0);
	});
});

// The elder dragon comes six minutes after the second of the dragon that gave
// a side its soul, and six minutes after it is taken; without a soul there is
// none, and it has no time of its own (plan 35, #905).
describe("the elder after the soul (#905)", () => {
	const THREE: Drake[] = ["cloud", "ocean", "ocean"];
	/** Blue with three dragons and red with `red`, at `minute`. */
	const threeDrakes = (minute: number, red: Drake[] = []): MatchState => {
		const state = inMinute(minute);
		return {
			...state,
			blue: { ...state.blue, drakes: THREE },
			red: { ...state.red, drakes: red },
		};
	};
	/** Blue's soul taken at `second` of `minute`. */
	const soulAt = (minute: number, second: number) =>
		applyEvents(threeDrakes(minute), [taken("dragon", minute, second)]);

	it("O15 · the rules give the elder a respawn and no time of its own", () => {
		expect(rules.objectives.elder).toEqual({ respawn: 360 });
	});

	it("O5 · a soul at 18:00 brings the elder at 24:00, one at 40:00 at 46:00", () => {
		const early = soulAt(19, 0);
		expect(early.blue.drakes).toHaveLength(4);
		expect(early.objectives.elder).toBe(at(25, 0));
		expect(objectiveUp(inMinute(25, early), "elder", at(24, 59))).toBe(false);
		expect(objectiveUp(inMinute(25, early), "elder", at(25, 0))).toBe(true);
		expect(soulAt(41, 0).objectives.elder).toBe(at(47, 0));
	});

	it("O5 · the elder is contested from the second it spawns, inside its minute", () => {
		const soul = soulAt(19, 20);
		for (let minute = 19; minute <= 24; minute++) {
			expect(elder.due(inMinute(minute, soul))).toBe(false);
		}
		expect(elder.due(inMinute(25, soul))).toBe(true);
		expect(elder.window?.(inMinute(25, soul))).toEqual([20, 60]);
		expect(elder.window?.(inMinute(26, soul))).toEqual([0, 60]);
	});

	it("O5 · a taken elder is back six minutes after the second it fell", () => {
		const soul = soulAt(19, 0);
		const fell = applyEvents(inMinute(26, soul), [taken("elder", 26, 30)]);
		expect(fell.objectives.elder).toBe(at(32, 30));
		expect(objectiveUp(inMinute(32, fell), "elder", at(32, 29))).toBe(false);
		expect(objectiveUp(inMinute(32, fell), "elder", at(32, 30))).toBe(true);
	});

	it("O5 · without a soul there is no elder, whatever the minute: three dragons each, dragons all game", () => {
		const level = threeDrakes(30, THREE);
		for (let minute = 30; minute <= 70; minute += 5) {
			const state = inMinute(minute, level);
			expect(elder.due(state)).toBe(false);
			expect(objectiveUp(state, "elder", at(minute, 30))).toBe(false);
			expect(dragon.due(state)).toBe(true);
		}
	});

	it("O5 · a dragon that is not the soul leaves the elder as it was", () => {
		const third = applyEvents(inMinute(19), [taken("dragon", 19, 0)]);
		expect(third.objectives.elder).toBe(base().objectives.elder);
		expect(elder.due(inMinute(60, third))).toBe(false);
	});

	it("O5 · the soul stops the dragons", () => {
		const soul = soulAt(19, 0);
		expect(dragon.due(inMinute(25, soul))).toBe(false);
	});
});

describe("a dragon is not always contested as it spawns (#1197)", () => {
	/** Share of `seeds` games in which the dragon falls in the minute after `state`. */
	const takenShare = (state: MatchState, seeds = 400) => {
		let fell = 0;
		for (let seed = 0; seed < seeds; seed++) {
			const { events } = playMinute(
				{ ...state, context: { ...state.context, seed } },
				[dragon],
			);
			if (events.some((e) => e.kind === "dragon")) fell++;
		}
		return fell / seeds;
	};
	// A dragon taken at 9:00 is back at 14:00, one taken at 9:50 at 14:50.
	const second = applyEvents(inMinute(10), [taken("dragon", 10, 0)]);
	const lateSecond = applyEvents(inMinute(10), [taken("dragon", 10, 50)]);

	it("O18 · the chances per minute are the pro ones, the first dragon apart from the rest", () => {
		const { dragonWait } = timelines.bands.k35;
		expect(UNFORCED_DRAGON).toEqual({
			first: dragonWait.first.perMinuteBp,
			later: dragonWait.later.perMinuteBp,
		});
	});

	it("O18 · the first dragon falls in its first minute in about a quarter of the games", () => {
		const share = takenShare(inMinute(5));
		expect(share).toBeGreaterThan(0.15);
		expect(share).toBeLessThan(0.35);
	});

	it("O18 · a later dragon falls in its first whole minute in more than half of the games", () => {
		const share = takenShare(inMinute(14, second));
		expect(share).toBeGreaterThan(0.45);
		expect(share).toBeLessThan(0.7);
	});

	it("O18 · a dragon up for part of a minute has the chance of its seconds (#1347)", () => {
		const { first, later } = UNFORCED_DRAGON;
		const up = (state: MatchState, minute: number) =>
			dragonChance(inMinute(minute, state), at(minute, 59));
		expect(up(base(), 6)).toBe(first);
		expect(up(second, 15)).toBe(later);
		// Up for the last 10 s and, taken at 9:30, for the last half minute.
		expect(up(lateSecond, 15)).toBe(chanceWithin(later, 10));
		const half = applyEvents(inMinute(10), [taken("dragon", 10, 30)]);
		expect(up(half, 15)).toBe(chanceWithin(later, 30));
		expect(up(half, 16)).toBe(later);
	});

	it("O18 · a dragon up for the last 10 s of a minute falls in it far less often", () => {
		const whole = takenShare(inMinute(14, second));
		const tail = takenShare(inMinute(14, lateSecond));
		expect(tail).toBeGreaterThan(0);
		expect(tail).toBeLessThan(whole / 3);
	});

	it("O18 · a dragon not taken stays up, and the next minute is contested again", () => {
		const state = inMinute(5);
		const missed = Array.from({ length: 20 }, (_, seed) =>
			playMinute({ ...state, context: { ...state.context, seed } }, [dragon]),
		).filter(({ events }) => events.length === 0);
		expect(missed.length).toBeGreaterThan(0);
		for (const { state: after } of missed) {
			const next = inMinute(after.minute + 1, after);
			expect(after.objectives.dragon).toBe(rules.objectives.dragon.first);
			expect(dragon.due(next)).toBe(true);
			expect(dragon.window?.(next)).toEqual([0, 60]);
		}
	});
});
