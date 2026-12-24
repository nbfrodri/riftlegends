import { describe, expect, it } from "vitest";
import towers from "../content/real/pro-towers.json";
import { abs, min } from "../math";
import { idiv } from "../math/int";
import { createRng } from "../rng/streams";
import { stepWindow } from "./contests/conversion";
import { reach, SHORT } from "./contests/reach";
import { innerTowerChance } from "./contests/siege-chances";
import { type Loss, target } from "./contests/structure-fall";
import { pushChance, STRUCTURE_CONTESTS } from "./contests/structures";
import { defended } from "./fixtures/defended";
import { matchSetup } from "./fixtures/setup";
import { NO_FALL } from "./map-state";
import { gameSecond } from "./player-state";
import { createMatch, type MatchState } from "./state";

// #1478: a lane's inner tower falls on the pros' timing. A push with the numbers
// takes it as it takes the outer one, and a side goes for it in a minute as often, next
// to the outer towers, as the pros take one per minute it stands exposed.

const SCALE = 10_000;
const AT = gameSecond(17, 30);
const base = createMatch(matchSetup({ seed: 7 }));
/** The game of `state` with another seed, which is all a side's choice to go for a tower reads of it. */
const seeded = (state: MatchState, seed: number): MatchState => ({
	...state,
	context: { ...state.context, seed },
});
const [push] = STRUCTURE_CONTESTS as [(typeof STRUCTURE_CONTESTS)[number]];
/** Second of the game each objective is up: never, so a window goes for structures. */
const NEVER = {
	grub: 99_999,
	dragon: 99_999,
	herald: 99_999,
	baron: 99_999,
	elder: 99_999,
};

/** Red with its top outer tower down at 16:00 and nothing else. */
const outerDown: Loss = {
	towers: { top: 1, mid: 0, bot: 0 },
	towerSeconds: { top: [960], mid: [], bot: [] },
	nexusTowers: [0, 0],
	nexusTowerFalls: [NO_FALL, NO_FALL],
	inhibitors: { top: 0, mid: 0, bot: 0 },
	inhibitorFalls: { top: NO_FALL, mid: NO_FALL, bot: NO_FALL },
	plates: { top: 0, mid: 0, bot: 0 },
};

/** The pros' inner towers per exposed second over their outer ones', per 10,000, in span `i`. */
function proRatio(i: number) {
	const [outerFalls = 0, outerSeconds = 0] = towers.laneTowers.outer[i] ?? [];
	const [innerFalls = 0, innerSeconds = 0] = towers.laneTowers.inner[i] ?? [];
	return min(
		SCALE,
		idiv(innerFalls * outerSeconds * SCALE, innerSeconds * outerFalls),
	);
}

describe("#1478 · inner towers on the pros' timing", () => {
	it("a side goes for an inner tower as often, next to the outer ones, as the pros take one, by 5-minute span from 15:00", () => {
		// Minute 16 is 15:00 to 15:59; minute 36 opens the last span.
		const spans = [16, 21, 26, 31, 36];
		spans.forEach((minute, i) => {
			expect(innerTowerChance(minute)).toBe(proRatio(i));
			expect(innerTowerChance(minute + 4)).toBe(proRatio(i));
		});
		expect(innerTowerChance(50)).toBe(proRatio(4));
		// Before 15:00 the first span holds it back too.
		expect(innerTowerChance(12)).toBe(proRatio(0));
		// The pros' inner towers wait: about a fifth of the outer ones' pace
		// from 15:00 to 19:59, nearly the same from 25:00.
		expect(proRatio(0)).toBeLessThan(2500);
		expect(proRatio(2)).toBeGreaterThan(7000);
	});

	it("without going for it, a push or a window stops at the inner tower; the outer ones and the rest still fall", () => {
		const holds = { ...SHORT, inner: false };
		expect(target(outerDown, "top", AT, holds)).toBeNull();
		expect(target(outerDown, "top", AT, SHORT)).toEqual({
			kind: "tower",
			tier: 2,
		});
		expect(target(outerDown, "mid", AT, holds)).toEqual({
			kind: "tower",
			tier: 1,
		});
	});

	// Without the numbers the outer one has a pace of its own (#2005).
	it("a push with the numbers takes an inner tower as it takes an outer one at the same second", () => {
		const state = defended(
			{ ...base, minute: 18 },
			0,
			Number.POSITIVE_INFINITY,
		);
		for (const second of [gameSecond(16, 0), AT, gameSecond(28, 0)])
			expect(
				pushChance(
					state,
					"blue",
					{ kind: "tower", tier: 2 },
					second,
					outerDown,
				),
			).toBe(
				pushChance(
					state,
					"blue",
					{ kind: "tower", tier: 1 },
					second,
					outerDown,
				),
			);
	});

	it("goes for it in a share of the sides and minutes near its chance, the same each time it is asked", () => {
		let goes = 0;
		const runs = 2000;
		for (let seed = 1; seed <= runs; seed++) {
			const state = { ...seeded(base, seed), minute: 17 };
			const first = reach(state, "blue", gameSecond(17, 5));
			expect(reach(state, "blue", gameSecond(17, 50)).inner).toBe(first.inner);
			if (first.inner) goes++;
		}
		const chance = innerTowerChance(17);
		expect(abs(idiv(goes * SCALE, runs) - chance)).toBeLessThan(400);
	});
});

describe("#1478 · the inner tower gate through a whole push and a whole window", () => {
	const MINUTE = 17;
	/** Red with its top outer tower down at 16:00 and two towers down in mid and bot: only top's inner tower is in reach before the base. */
	const exposed = (seed: number): MatchState => {
		const state = createMatch(matchSetup({ seed }));
		return {
			...state,
			minute: MINUTE,
			red: {
				...state.red,
				towers: { top: 1, mid: 2, bot: 2 },
				towerSeconds: {
					top: [960],
					mid: [900, 960],
					bot: [900, 960],
				},
			},
		};
	};
	/** A seed whose blue side goes, or does not go, for the inner towers in minute 17. */
	const seedWhere = (goes: boolean) => {
		for (let seed = 1; seed < 500; seed++)
			if (reach(exposed(seed), "blue", AT).inner === goes) return seed;
		throw new Error(`No seed with inner ${goes}`);
	};
	/** Blue's inner tower falls in top over `runs` pushes of the minute. */
	const pushed = (state: MatchState, runs: number) =>
		Array.from({ length: runs }, (_, i) =>
			push.resolve(state, createRng(i + 1), 5),
		)
			.flat()
			.filter((e) => e.side === "blue" && e.kind === "tower" && e.tier === 2);
	/** Blue's events over `runs` attempts of a window opened at 17:05. */
	const windowed = (state: MatchState, runs: number) => {
		const start = gameSecond(MINUTE, 5);
		const open: MatchState = {
			...state,
			objectives: NEVER,
			window: {
				side: "blue",
				at: start,
				until: start + 400,
				lead: 5,
				started: true,
			},
		};
		return Array.from({ length: runs }, (_, i) =>
			stepWindow(open, createRng(i + 1)),
		).flatMap(({ events }) => events);
	};

	it("a push takes the exposed inner tower only in a minute its side goes for it", () => {
		expect(pushed(exposed(seedWhere(true)), 200).length).toBeGreaterThan(0);
		expect(pushed(exposed(seedWhere(false)), 200)).toEqual([]);
	});

	it("a window takes the exposed inner tower only in a minute its side goes for it", () => {
		const taken = windowed(exposed(seedWhere(true)), 60);
		expect(taken.some((e) => e.kind === "tower" && e.tier === 2)).toBe(true);
		expect(windowed(exposed(seedWhere(false)), 60)).toEqual([]);
	});
});
