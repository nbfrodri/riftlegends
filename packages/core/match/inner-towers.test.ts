import { describe, expect, it } from "vitest";
import innerTowers from "../content/real/pro-inner-towers.json";
import towers from "../content/real/pro-towers.json";
import { abs, min } from "../math";
import { idiv } from "../math/int";
import { createRng } from "../rng/streams";
import { stepWindow } from "./contests/conversion";
import { innerTowerChance, reach, SHORT } from "./contests/reach";
import {
	type Loss,
	pushChance,
	STRUCTURE_CONTESTS,
	target,
} from "./contests/structures";
import { withBaron } from "./fixtures/baron";
import { defended } from "./fixtures/defended";
import { matchSetup } from "./fixtures/setup";
import { NO_FALL } from "./map-state";
import { gameSecond } from "./player-state";
import { createMatch, LANES, type MatchState } from "./state";

// #1478: a lane's inner tower falls on the pros' timing. A push takes it as
// it takes the outer one, and a side goes for it in a minute as often, next
// to the outer towers, as the pros take one per minute it stands exposed.
// From 20:00 (#1848), apart with the reach of a push (few defenders up or the
// baron's buff) and without it.

const SCALE = 10_000;
const AT = gameSecond(17, 30);
const base = createMatch(matchSetup({ seed: 7 }));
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

/** How often the inner towers of `inner` fall per exposed second next to the outer ones of `outer`, per 10,000. */
function proRatio(
	[innerFalls = 0, innerSeconds = 0]: readonly number[] = [],
	[outerFalls = 0, outerSeconds = 0]: readonly number[] = [],
) {
	return min(
		SCALE,
		idiv(innerFalls * outerSeconds * SCALE, innerSeconds * outerFalls),
	);
}

describe("#1478 · inner towers on the pros' timing", () => {
	it("before 20:00 a side goes for an inner tower as often, next to the outer ones, as the pros take one", () => {
		// Minute 16 is 15:00 to 15:59; before it the first span holds too.
		const { outer, inner } = towers.laneTowers;
		const ratio = proRatio(inner[0], outer[0]);
		for (const minute of [12, 16, 20])
			for (const withReach of [true, false])
				expect(innerTowerChance(minute, withReach)).toBe(ratio);
		// The pros' inner towers wait: about a fifth of the outer ones' pace.
		expect(ratio).toBeLessThan(2500);
	});

	it("from 20:00, with the reach of a push it goes as often, next to the outer ones, as the pros with it, by 5-minute span (#1848)", () => {
		// Minute 21 is 20:00 to 20:59; minute 36 opens the last span.
		[21, 26, 31, 36].forEach((minute, i) => {
			const { withReach, outerWithReach } = innerTowers;
			const ratio = proRatio(withReach[i], outerWithReach[i]);
			expect(innerTowerChance(minute, true)).toBe(ratio);
			expect(innerTowerChance(minute + 4, true)).toBe(ratio);
			expect(innerTowerChance(minute, false)).toBeLessThan(ratio);
		});
		expect(innerTowerChance(50, true)).toBe(innerTowerChance(36, true));
	});

	it.each([
		[22, 0],
		[27, 1],
		[32, 2],
	])(
		"in minute %i an even team without reach takes as many per minute a lane stands exposed as the pros (#1848)",
		(minute, span) => {
			const runs = 4000;
			let taken = 0;
			for (let seed = 1; seed <= runs; seed++) {
				const state = {
					...base,
					context: { ...base.context, seed },
					minute,
					red: { ...base.red, towers: { top: 1, mid: 1, bot: 1 } },
				};
				taken += push
					.resolve(state, createRng(seed), 5)
					.filter(
						(e) => e.side === "blue" && e.kind === "tower" && e.tier === 2,
					).length;
			}
			const [falls = 0, seconds = 0] = innerTowers.withoutReach[span] ?? [];
			const pro = (falls * 60) / seconds;
			const minutes = runs * LANES.length;
			expect(
				(taken / minutes - pro) ** 2,
				`${taken / minutes} against ${pro}`,
			).toBeLessThanOrEqual((16 * pro) / minutes);
		},
	);

	it("goes more often with few defenders up or the baron's buff, from 20:00 only (#1848)", () => {
		const share = (minute: number, change: (state: MatchState) => MatchState) =>
			Array.from({ length: 1000 }, (_, seed) =>
				change({ ...createMatch(matchSetup({ seed: seed + 1 })), minute }),
			).filter((state) => reach(state, "blue", gameSecond(minute, 30)).inner)
				.length;
		const alone = (state: MatchState) => state;
		const few = (minute: number) => (state: MatchState) =>
			defended(state, 1, gameSecond(minute + 1, 0));
		const buffed = (minute: number) => (state: MatchState) =>
			withBaron(state, minute + 3);
		const late = share(23, alone);
		expect(share(23, few(23))).toBeGreaterThan(late);
		expect(share(23, buffed(23))).toBe(share(23, few(23)));
		expect(share(18, few(18))).toBe(share(18, alone));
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

	it("a push takes an inner tower as it takes an outer one at the same second", () => {
		const state = { ...base, minute: 18 };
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
			const state = { ...createMatch(matchSetup({ seed })), minute: 17 };
			const first = reach(state, "blue", gameSecond(17, 5));
			expect(reach(state, "blue", gameSecond(17, 50)).inner).toBe(first.inner);
			if (first.inner) goes++;
		}
		const chance = innerTowerChance(17, false);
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
