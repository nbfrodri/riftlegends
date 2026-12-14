import { expect, test } from "vitest";
import { emptyPlayers } from "./timeline-players.ts";
import { gankTrades, hasGankKill } from "./timeline-gank-trades.ts";
import type { GameDigest, Kill } from "./timelines.ts";

const game = (kills: Kill[]): GameDigest => ({
	end: 2000,
	winner: 100,
	deaths: kills
		.map(([second, victim]): [number, number] => [second, victim])
		.sort((a, b) => a[0] - b[0]),
	kills,
	grubs: [],
	turrets: [],
	levels: Array.from({ length: 10 }, () => []),
	objectives: [],
	gold14: null,
	plates: [],
	gold5: [],
	goldEnd: null,
	players: emptyPlayers(),
});

/** Places in each lane and off them. */
const TOP = [1000, 8000] as const;
const BOT = [8000, 1000] as const;
const JUNGLE = [3500, 7500] as const;

const kill = (
	[second, victim, killer, assists]: [number, number, number, number[]],
	[x, y]: readonly [number, number],
): Kill => [second, victim, killer, assists, x, y, 0];

const none = { top: 0, jungle: 0, mid: 0, bot: 0, support: 0 };

// Participants 1-5 are blue's top, jungle, mid, bot and support; 6-10 red's.
test("the gank moments by their score, and who else died in them, by the lane of the gank kill (#1535)", () => {
	const result = gankTrades([
		game([
			// 4:00: blue's jungler ganks top and kills red's top alone: 1–0.
			kill([240, 6, 2, []], TOP),
			// 7:00: blue ganks bot and kills red's ADC; red's support kills
			// blue's jungler and blue's support finishes red's support: 2–1.
			kill([420, 9, 4, [2]], BOT),
			kill([425, 2, 10, []], BOT),
			kill([430, 10, 5, []], JUNGLE),
			// 9:00: a lone kill without a jungler: no gank.
			kill([540, 8, 3, []], [7400, 7400]),
			// 15:00: past the laning phase: no gank.
			kill([900, 6, 2, []], TOP),
		]),
	]);
	expect(result.kills).toBe(2);
	// Row `k - 1`: moments where the ganked side lost `k`, by the gankers' deaths.
	expect(result.score).toEqual([
		[1, 0, 0, 0, 0, 0],
		[0, 1, 0, 0, 0, 0],
		[0, 0, 0, 0, 0, 0],
		[0, 0, 0, 0, 0, 0],
		[0, 0, 0, 0, 0, 0],
	]);
	// Not the gank kill itself: red's support besides red's ADC, and blue's jungler.
	expect(result.victims).toEqual({
		"lane-top": none,
		"lane-mid": none,
		"lane-bot": { ...none, support: 1 },
	});
	expect(result.gankers).toEqual({
		"lane-top": none,
		"lane-mid": none,
		"lane-bot": { ...none, jungle: 1 },
	});
});

test("a moment with two gank kills is one gank moment, scored once", () => {
	const result = gankTrades([
		game([
			// Blue's jungler kills red's ADC and red's support in bot: 2–0.
			kill([420, 9, 2, [4]], BOT),
			kill([422, 10, 4, [2]], BOT),
		]),
	]);
	expect(result.kills).toBe(2);
	expect(result.score[1]).toEqual([1, 0, 0, 0, 0, 0]);
	expect(result.victims["lane-bot"]).toEqual({ ...none, support: 1 });
});

test("a moment has a gank kill when one of its deaths is a gank kill", () => {
	const g = game([
		kill([420, 9, 2, [4]], BOT),
		kill([430, 3, 8, []], JUNGLE),
		kill([700, 3, 8, []], JUNGLE),
	]);
	expect(
		hasGankKill(g, [
			[420, 9],
			[430, 3],
		]),
	).toBe(true);
	expect(hasGankKill(g, [[700, 3]])).toBe(false);
});
