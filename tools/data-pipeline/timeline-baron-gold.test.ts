import { expect, test } from "vitest";
import { emptyDigest } from "./digest.fixtures.ts";
import { baronGold } from "./timeline-baron-gold.ts";
import type { GameDigest } from "./timelines.ts";

/** Everyone at level 18 from the first minute: a death at 25:00 lasts more than 50 s. */
const late = Array.from({ length: 10 }, () =>
	Array.from({ length: 17 }, () => 60),
);
/** Gold of both teams with blue `percent` ahead of what both have, at every mark. */
const ahead = (percent: number): GameDigest["gold5"] =>
	Array.from({ length: 8 }, () => [
		50_000 + 500 * percent,
		50_000 - 500 * percent,
	]);
const digest = (own: Partial<GameDigest>) =>
	emptyDigest({ end: 1799, levels: late, ...own });
const times = (n: number, own: Partial<GameDigest>) =>
	Array.from({ length: n }, () => digest(own));

/** Blue, `percent` ahead, picks red's top off at 25:00 and the game ends 40 s later; `taken` of the `n` games have the baron at 25:30. */
const picks = (percent: number, n: number, taken: number) => [
	...times(taken, {
		gold5: ahead(percent),
		deaths: [[1500, 6]],
		objectives: [[1530, "baron", 100]],
		end: 1531,
	}),
	...times(n - taken, {
		gold5: ahead(percent),
		deaths: [[1500, 6]],
		end: 1530,
	}),
];

/** The first baron falls to blue in `won` of `n` games with it `percent` ahead and nobody dead. */
const quiet = (percent: number, n: number, won: number) => [
	...times(won, { gold5: ahead(percent), objectives: [[1530, "baron", 100]] }),
	...times(n - won, {
		gold5: ahead(percent),
		objectives: [[1530, "baron", 200]],
	}),
];

test("how much more often the baron falls after a lone kill for each 1 % its side is ahead in gold (#2069)", () => {
	// Twice as often 5 % ahead as 5 % behind: 2 ^ (1 / 10) a point.
	const { first } = baronGold([
		...picks(-5, 100, 20),
		...picks(5, 100, 40),
	]).picked;
	expect(first.perPercentBp).toBe(10_718);
	// At level gold it is the geometric mean of both over their mean.
	expect(first.levelBp).toBe(Math.round((10_000 * Math.sqrt(20 * 40)) / 30));
});

test("the gold of the side that got the kill counts, not blue's", () => {
	const flipped = (games: GameDigest[]) =>
		games.map((game) => ({
			...game,
			gold5: game.gold5.map(([blue, red]): [number, number] => [red, blue]),
			deaths: game.deaths.map(([at]): [number, number] => [at, 1]),
		}));
	const games = [...picks(-5, 100, 20), ...picks(5, 100, 40)];
	expect(baronGold(flipped(games)).picked).toEqual(baronGold(games).picked);
});

test("how much the odds of taking a baron nobody was picked off for grow with each 1 % of gold, the first apart from the later (#2069)", () => {
	// 73.1 % for the side 5 % ahead are odds of e: 0.2 a point.
	const first = quiet(5, 1000, 731);
	const { quiet: slopes } = baronGold(first);
	expect(slopes.first).toBeGreaterThan(1990);
	expect(slopes.first).toBeLessThan(2010);
	expect(slopes.later).toBe(0);
	// A later one, of another slope, leaves the first as it was.
	const later = (team: 100 | 200): Partial<GameDigest> => ({
		gold5: ahead(5),
		end: 2300,
		objectives: [
			[1300, "baron", 100],
			[2000, "baron", team],
		],
	});
	const both = baronGold([...times(9, later(100)), ...times(1, later(200))]);
	// Odds of 9 to 1: ln 9 over 5 points.
	expect(both.quiet.later).toBe(4394);
});

test("a baron in the minute after a won fight, or after a lone kill, is no quiet one", () => {
	const after = (deaths: GameDigest["deaths"]) =>
		baronGold(
			times(3, {
				gold5: ahead(5),
				deaths,
				objectives: [[1530, "baron", 100]],
			}).concat(quiet(5, 1000, 731)),
		).quiet.first;
	const alone = baronGold(quiet(5, 1000, 731)).quiet.first;
	expect(after([[1500, 6]])).toBe(alone);
	expect(
		after([
			[1500, 6],
			[1501, 7],
		]),
	).toBe(alone);
	expect(after([])).toBeGreaterThan(alone);
});
