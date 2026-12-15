import { expect, test } from "vitest";
import { gankMoments, hasGankKill } from "./timeline-gank-trades.ts";
import { emptyPlayers } from "./timeline-players.ts";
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

/**
 * Counts by the gank's lane (top, mid, bot), the role of its first victim and
 * the role of each other death, all 0 but a 1 at each of `cells`.
 */
const tables = (...cells: [number, number, number][]) => {
	const counts = [0, 1, 2].map(() =>
		[0, 1, 2, 3, 4].map(() => [0, 0, 0, 0, 0]),
	);
	for (const [lane, first, role] of cells) {
		const row = counts[lane]?.[first];
		if (row) row[role] = (row[role] ?? 0) + 1;
	}
	return counts;
};

// Participants 1-5 are blue's top, jungle, mid, bot and support; 6-10 red's.
test("the gank moments by their score, and who else died in them (#1535)", () => {
	const result = gankMoments([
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
	// Two gank kills, one of them the only death of its moment (K72).
	expect(result.kills).toBe(2);
	expect(result.lone).toBe(1);
	// Row `k - 1`: moments where the ganked side lost `k`, by the gankers' deaths.
	expect(result.score).toEqual([
		[1, 0, 0, 0, 0, 0],
		[0, 1, 0, 0, 0, 0],
		[0, 0, 0, 0, 0, 0],
		[0, 0, 0, 0, 0, 0],
		[0, 0, 0, 0, 0, 0],
	]);
	// Not the gank kill itself: red's support besides red's ADC, and blue's
	// jungler, by the gank's lane and the role of its first victim (user,
	// 14-12): a bot gank on red's ADC.
	expect(result.victims).toEqual(tables([2, 3, 4]));
	expect(result.gankers).toEqual(tables([2, 3, 1]));
	// Where those two fell, from the victim's side: blue's jungler in the bot
	// lane, red's support in blue's jungle (lane, river, pit, own jungle,
	// enemy jungle).
	expect(result.zones).toEqual([1, 0, 0, 0, 1]);
});

test("the other deaths of a gank moment by where they fell: river, pits and each side's jungle", () => {
	const result = gankMoments([
		game([
			// 6:00: blue's jungler kills red's ADC in bot; then red's jungler
			// falls in the river, red's mid at the dragon's pit and blue's
			// support in blue's own jungle.
			kill([360, 9, 2, []], BOT),
			kill([362, 7, 4, []], [11000, 3500]),
			kill([364, 8, 2, [4]], [9800, 4400]),
			kill([366, 5, 9, []], [7000, 4000]),
		]),
	]);
	expect(result.zones).toEqual([0, 1, 1, 1, 0]);
});

test("a moment with two gank kills is one gank moment, scored once", () => {
	const result = gankMoments([
		game([
			// Blue's jungler kills red's ADC and red's support in bot: 2–0.
			kill([420, 9, 2, [4]], BOT),
			kill([422, 10, 4, [2]], BOT),
		]),
	]);
	expect(result.kills).toBe(2);
	expect(result.lone).toBe(0);
	expect(result.score[1]).toEqual([1, 0, 0, 0, 0, 0]);
	expect(result.victims).toEqual(tables([2, 3, 4]));
});

test("the other deaths of a gank moment by the gank's lane: a mid gank's, in the middle row", () => {
	const result = gankMoments([
		game([
			// 6:00: blue's jungler kills red's mid in mid; red's support falls
			// in bot and blue's top in top.
			kill([360, 8, 2, []], [7400, 7400]),
			kill([363, 10, 4, []], BOT),
			kill([366, 1, 6, []], TOP),
		]),
	]);
	expect(result.victims).toEqual(tables([1, 2, 4]));
	expect(result.gankers).toEqual(tables([1, 2, 0]));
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

test("a gank moment with a roam kill counts for K72 but is left out of the trades, the roams' job", () => {
	const result = gankMoments([
		game([
			// 5:00: blue's jungler and mid kill red's top in top: a gank kill
			// with the mid away from his lane, a roam kill.
			kill([300, 6, 2, [3]], TOP),
			// 5:05: red's jungler answers on blue's mid there, a gank kill too.
			kill([305, 3, 7, []], TOP),
			// 8:00: blue's jungler ganks bot alone and kills red's ADC: 1–0.
			kill([480, 9, 2, []], BOT),
		]),
	]);
	expect(result.kills).toBe(3);
	expect(result.lone).toBe(1);
	expect(result.score[0]).toEqual([1, 0, 0, 0, 0, 0]);
	expect(result.gankers).toEqual(tables());
});

test("first bot victims count the first K65 kill, even in roam moments (#1567)", () => {
	const { firstBot } = gankMoments([
		game([
			kill([180, 7, 2, []], BOT),
			kill([181, 9, 2, [3]], BOT),
			kill([183, 10, 2, []], BOT),
			kill([240, 10, 2, []], BOT),
			kill([300, 9, 2, []], TOP),
			kill([360, 6, 2, []], BOT),
			kill([365, 9, 2, []], BOT),
		]),
	]);
	expect(firstBot).toEqual({ bot: 1, support: 1 });
});
