import { ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import siege from "../content/real/pro-base.json";
import { idiv } from "../math/int";
import { lazy } from "../test/lazy";
import { gap } from "./calibration/band-math";
import { pushReach, reach, windowReach } from "./contests/reach";
import {
	AFTER_FIGHT_GOT,
	BARON_INNER_GOT,
	baronInnerPace,
	innerAfterFightChance,
	nextInnerChance,
} from "./contests/siege-chances";
import { pushChance } from "./contests/structures";
import { withBaron } from "./fixtures/baron";
import { matchSetup } from "./fixtures/setup";
import { gameSecond, type PlayerState } from "./player-state";
import { createMatch, type MatchState } from "./state";

// #2027: with the baron's buff the pros take the inner towers at a pace that
// depends on the lanes they have open, and the winner of a fight goes for one
// or not, once. The simulation went for them as without the buff, minute by
// minute, and then took them all in a row.

const SCALE = 10_000;
const MINUTE = 29;
/** Blue's buff starts at the start of minute 28 and lasts three. */
const EXPIRES = 31;
const RUNS = 4000;
/** When the fight ends, and a second a while after it. */
const FOUGHT = gameSecond(MINUTE, 10);
const NOW = gameSecond(MINUTE, 40);

const base = lazy(() => createMatch(matchSetup()));

/** Seconds the towers of a lane fall at: before the fight. */
const DOWN = [1100, 1300];
/** Blue with the baron and red's outer towers down, with `open` lanes open. */
const buffed = (open: number, seed = 1): MatchState => {
	const state = base();
	const towers = (index: number) => (index < open ? 2 : 1);
	const at = (index: number) => DOWN.slice(0, towers(index));
	return withBaron(
		{
			...state,
			context: { ...state.context, seed },
			minute: MINUTE,
			red: {
				...state.red,
				towers: { top: towers(0), mid: towers(1), bot: towers(2) },
				towerSeconds: { top: at(0), mid: at(1), bot: at(2) },
			},
		},
		EXPIRES,
	);
};

/** `state` after a fight that left two of red's players down until past the buff. */
const won = (state: MatchState): MatchState => {
	const down = (player: PlayerState, i: number): PlayerState =>
		i < 2
			? { ...player, diedAt: FOUGHT, respawnAt: gameSecond(EXPIRES + 1, 0) }
			: player;
	const { players } = state.red;
	return {
		...state,
		fought: FOUGHT,
		red: {
			...state.red,
			players: Object.fromEntries(
				ROLES.map((role, i) => [role, down(players[role], i)]),
			) as typeof players,
		},
	};
};

const pushes = (state: MatchState, at = NOW, loser = state.red) =>
	pushReach(state, "blue", loser, "bot", at).inner;
const windows = (state: MatchState, at = NOW) =>
	windowReach(state, "blue", at).inner;
/** The share of the matches in which blue goes for an inner tower, per 10,000. */
const share = (goes: (seed: number) => boolean) =>
	(Array.from({ length: RUNS }, (_, seed) => goes(seed + 1)).filter(Boolean)
		.length *
		SCALE) /
	RUNS;
/** Four standard errors of a share of `RUNS`, at most. */
const MARGIN = 4 * 79;

describe("#2027 · inner towers with the baron's buff", () => {
	it("falls to its pushes at the pros' pace with as many lanes open, over what the simulation gets", () => {
		const spans = [20 * 60, 25 * 60, 30 * 60];
		siege.baronTowers.inner.forEach(([taken = 0, seconds = 1], open) => {
			spans.forEach((from, span) => {
				const got = BARON_INNER_GOT[open]?.[span] ?? 0;
				const pace = baronInnerPace(open, from);
				expect((pace * got) / SCALE ** 2).toBeCloseTo(
					(taken * 60) / seconds,
					2,
				);
				// Each span holds until the next one starts.
				expect(baronInnerPace(open, from + 299)).toBe(pace);
			});
		});
		// Every lane open leaves none, and one more counts as two.
		expect(baronInnerPace(3, NOW)).toBe(baronInnerPace(2, NOW));
	});

	it("a push with it always goes for one, and takes it more often with a lane open", () => {
		for (let seed = 1; seed <= 200; seed++)
			expect(pushes(buffed(0, seed))).toBe(true);
		const chance = (open: number) =>
			pushChance(buffed(open), "blue", { kind: "tower", tier: 2 }, NOW);
		expect(chance(0)).toBeLessThan(chance(1));
	});

	it("without the numbers, a push won takes an outer one as long as the buff lasts", () => {
		const outer = (state: MatchState, at: number) =>
			pushChance(state, "blue", { kind: "tower", tier: 1 }, at);
		expect(outer(buffed(0), NOW)).toBe(SCALE);
		// The buff's last minute, too.
		const last = { ...buffed(0), minute: EXPIRES - 1 };
		expect(outer(last, gameSecond(EXPIRES - 1, 59))).toBe(SCALE);
	});

	it("with the numbers, a push has neither pace: an inner one falls as an outer one, whatever the lanes open", () => {
		const chance = (open: number, tier: 1 | 2) =>
			pushChance(won(buffed(open)), "blue", { kind: "tower", tier }, NOW);
		expect(chance(0, 1)).toBeLessThan(SCALE);
		for (const open of [0, 1, 2]) expect(chance(open, 2)).toBe(chance(0, 1));
	});
});

describe("#2027 · the choice of the winner of a fight with the baron", () => {
	it.each([0, 1, 2])(
		"he goes for an inner tower after as many fights as the pros with %i lanes open, over what the simulation gets",
		(open) => {
			const chance = innerAfterFightChance(open);
			const [followed = 0, fights = 1] =
				siege.baronTowers.afterFight[open] ?? [];
			const got = AFTER_FIGHT_GOT[open] ?? 0;
			expect((chance * got) / SCALE ** 2).toBeCloseTo(followed / fights, 3);
			const goes = share((seed) => windows(won(buffed(open, seed))));
			expect(gap(goes, chance)).toBeLessThan(MARGIN);
		},
	);

	it("he chooses once: the window and the pushes of any second of the fight's advantage agree", () => {
		for (let seed = 1; seed <= 300; seed++) {
			const state = won(buffed(1, seed));
			const goes = windows(state);
			expect(windows(state, NOW + 15)).toBe(goes);
			expect(pushes(state)).toBe(goes);
			const next = { ...state, minute: MINUTE + 1 };
			expect(windows(next, gameSecond(MINUTE + 1, 5))).toBe(goes);
			expect(pushes(next, gameSecond(MINUTE + 1, 5))).toBe(goes);
		}
	});

	it("once he opens a lane, he goes for the next one as often as the pros take a second", () => {
		[0, 1].forEach((before) => {
			/** With the lane he opened after the fight. */
			const opened = (seed: number): MatchState => {
				const state = won(buffed(before, seed));
				const lane = before === 0 ? "top" : "mid";
				const { towers, towerSeconds } = state.red;
				return {
					...state,
					red: {
						...state.red,
						towers: { ...towers, [lane]: 2 },
						towerSeconds: { ...towerSeconds, [lane]: [1100, FOUGHT + 20] },
					},
				};
			};
			const [again = 0, first = 1] = siege.baronTowers.second[before] ?? [];
			const chance = nextInnerChance(before + 1);
			expect(chance).toBe(idiv(again * SCALE, first));
			const goes = share((seed) => windows(opened(seed)));
			expect(gap(goes, chance)).toBeLessThan(MARGIN);
			// A push sees the lane one of its minute has just opened.
			for (let seed = 1; seed <= 100; seed++) {
				const state = opened(seed);
				const { red } = won(buffed(before, seed));
				expect(pushes({ ...state, red }, NOW, state.red)).toBe(pushes(state));
			}
		});
		expect(nextInnerChance(3)).toBe(0);
	});

	it("without the baron, the side goes for one minute by minute, as before", () => {
		for (let seed = 1; seed <= 100; seed++) {
			const state = won(buffed(1, seed));
			const plain = {
				...state,
				blue: { ...state.blue, buffs: base().blue.buffs },
			};
			expect(windows(plain)).toBe(reach(plain, "blue", NOW).inner);
			expect(pushes(plain)).toBe(reach(plain, "blue", NOW).inner);
		}
	});
});
