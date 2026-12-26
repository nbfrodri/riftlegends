import { expect, test } from "vitest";
import { emptyDigest } from "./digest.fixtures.ts";
import { baronFights } from "./timeline-baron-fights.ts";
import type { GameDigest } from "./timelines.ts";

const levels = Array.from({ length: 10 }, () =>
	Array.from({ length: 17 }, () => 60),
);
/** Blue took the baron at 25:00 and is `percent` ahead in gold; `won` of `n` fights at `at` go to blue, two dead against none. */
const fights = (
	percent: number,
	n: number,
	won: number,
	{
		at = 1560,
		down = [] as GameDigest["deaths"],
		holder = 100 as 100 | 200,
	} = {},
) =>
	Array.from({ length: n }, (_, index) => {
		const lost = index < won ? 6 : 1;
		return emptyDigest({
			end: 1799,
			levels,
			gold5: Array.from({ length: 5 }, () => [
				50_000 + 500 * percent,
				50_000 - 500 * percent,
			]),
			objectives: [[1500, "baron", holder]],
			deaths: [...down, [at, lost], [at + 5, lost + 1]],
		});
	});
/** Blue's top or red's is dead when the fight starts, as many times each, and it changes nothing. */
const topDown = (pid: number) => ({
	down: [[1530, pid]] as GameDigest["deaths"],
});
const level = [
	...fights(0, 1000, 731, topDown(1)),
	...fights(0, 1000, 731, topDown(6)),
];

test("the log odds that the baron's holder wins a fight, with level gold and for each 1 % he is ahead (#2069)", () => {
	// 73.1 % are odds of e. 5 % ahead, 88.1 %: odds of e².
	const found = baronFights([
		...level,
		...fights(5, 1000, 881, topDown(1)),
		...fights(5, 1000, 881, topDown(6)),
	]);
	expect(found.edge).toBeCloseTo(10_000, -2);
	expect(found.perPercent).toBeCloseTo(2000, -2);
});

test("the holder's gold and wins count, not blue's", () => {
	const mirrored = (percent: number, won: number) =>
		[1, 6].flatMap((pid) =>
			fights(-percent, 1000, 1000 - won, { ...topDown(pid), holder: 200 }),
		);
	const found = baronFights([...mirrored(0, 731), ...mirrored(5, 881)]);
	expect(found.edge).toBeCloseTo(10_000, -2);
	expect(found.perPercent).toBeCloseTo(2000, -2);
});

test("only fights with the baron on count: from 16 s to 180 s after it falls, two deaths or more and a winner", () => {
	const five = [1, 6].flatMap((pid) => fights(5, 1000, 881, topDown(pid)));
	const found = baronFights([...level, ...five]);
	const out = [
		...fights(5, 500, 0, { at: 1515 }),
		...fights(5, 500, 0, { at: 1681 }),
		...fights(5, 500, 0).map((game) => ({
			...game,
			deaths: game.deaths.slice(0, 1),
		})),
		...fights(5, 500, 0).map((game) => ({
			...game,
			deaths: [...game.deaths, [1566, 6], [1567, 7]] as GameDigest["deaths"],
		})),
	];
	expect(baronFights([...level, ...five, ...out])).toEqual(found);
	expect(
		baronFights([...level, ...five, ...fights(5, 500, 0, { at: 1680 })]),
	).not.toEqual(found);
});
