import { expect, test } from "vitest";
import { emptyDigest } from "./digest.fixtures.ts";
import {
	baronAfterFight,
	baronAfterPick,
	elderEdge,
} from "./timeline-lead-barons.ts";
import type { GameDigest } from "./timelines.ts";

// Going for the baron with a lead and what the elder adds in a fight (#2073).

const levels = Array.from({ length: 10 }, () => Array(17).fill(60));
const gold = (percent: number): GameDigest["gold5"] =>
	Array.from({ length: 7 }, () => [
		50_000 + 500 * percent,
		50_000 - 500 * percent,
	]);
type Objectives = GameDigest["objectives"];

/** `n` fights blue wins by two at 26:40, `percent` ahead, that give it the baron `taken` times. */
const fights = (
	percent: number,
	n: number,
	taken: number,
	before: Objectives = [],
) =>
	Array.from({ length: n }, (_, index) =>
		emptyDigest({
			levels,
			gold5: gold(percent),
			deaths: [
				[1590, 6],
				[1600, 7],
			],
			objectives: [
				...before,
				...(index < taken ? ([[1630, "baron", 100]] as Objectives) : []),
			],
		}),
	);

test("how the odds of the first baron after a won fight grow with the winner's gold, over the share of his fights (#2073)", () => {
	// Odds of 1 with level gold and of 3 at 10 %: 1.116 for each 1 %.
	const games = [...fights(0, 200, 100), ...fights(10, 200, 150)];
	const { levelBp, perPercentBp } = baronAfterFight(games);
	expect(perPercentBp / 10_000).toBeCloseTo(3 ** 0.1, 1);
	// 62.5 % of all: odds of 5/3, and of 1 with level gold.
	expect(levelBp / 10_000).toBeCloseTo(0.6, 1);
	// A later baron says nothing of the first.
	const later = fights(10, 200, 20, [[1201, "baron", 200]]);
	expect(baronAfterFight([...games, ...later])).toEqual({
		levelBp,
		perPercentBp,
	});
});

/** `n` lone kills of blue on `victim` at 26:40, `percent` ahead, that give it the baron 25 s later `taken` times. */
const picks = (
	victim: number,
	n: number,
	taken: number,
	percent = 0,
	before: Objectives = [],
) =>
	Array.from({ length: n }, (_, index) =>
		emptyDigest({
			levels,
			gold5: gold(percent),
			deaths: [[1600, victim]],
			objectives: [
				...before,
				...(index < taken ? ([[1625, "baron", 100]] as Objectives) : []),
			],
		}),
	);

test("the lone kills with the baron up and those that give it to their side, by span, and when (#2073)", () => {
	const before: Objectives = [[1201, "baron", 200]];
	const own = baronAfterPick([
		...picks(6, 100, 20),
		...picks(6, 50, 15, 0, before),
	]);
	const { first, later, seconds } = own;
	expect(first).toEqual([
		[0, 0],
		[0, 0],
		[0, 0],
		[20, 100],
		[0, 0],
	]);
	expect(later).toEqual([
		[15, 50],
		[0, 0],
	]);
	// 25 s after it is in the third ten.
	expect(seconds).toEqual([0, 0, 35, 0, 0, 0]);
});

test("what the gold and the rival's jungler dead do to the odds of the baron after a lone kill, over the share of all (#2073)", () => {
	// Odds of 1 to 4 on another with level gold; three times that on the
	// jungler, and at 10 %.
	const before: Objectives = [[1201, "baron", 200]];
	const games = [
		...picks(6, 100, 40, 0, before),
		...picks(6, 100, 60, 5, before),
		...picks(6, 500, 100),
		...picks(7, 700, 300),
		...picks(6, 700, 300, 10),
	];
	const { gold: weight, junglerBp } = baronAfterPick(games);
	expect(junglerBp / 10_000).toBeCloseTo(3, 1);
	expect(weight.first.perPercentBp / 10_000).toBeCloseTo(3 ** 0.1, 2);
	// 700 in 1,900: odds of 7 to 12, and of 1 to 4 with neither.
	expect(weight.first.levelBp / 10_000).toBeCloseTo(3 / 7, 2);
	// It is the side that killed, not blue: a poor blue picks as little.
	const poor = baronAfterPick([...games, ...picks(6, 700, 60, -10)]);
	expect(poor.gold.first.perPercentBp).toBeGreaterThan(10_000);
	// A later baron has a weight of its own.
	const later = picks(6, 200, 100, 10, before);
	expect(baronAfterPick([...games, ...later]).gold.first).toEqual(weight.first);
});

/** Blue has four dragons, its soul, by 30:00. */
const soul: Objectives = [900, 1200, 1500, 1800].map((at) => [
	at,
	"dragon",
	100,
]);
const elder = (side: 100 | 200): Objectives[number] => [1950, "dragon", side];
const baron: Objectives[number] = [1900, "baron", 100];

/** 200 fights at `at` with those objectives before, of which blue wins `won` in 1,000, two dead against none. */
const later = (
	won: number,
	objectives: Objectives,
	more: Partial<GameDigest> = {},
	at = 2000,
) =>
	Array.from({ length: 200 }, (_, index) => {
		const lost = 5 * index < won ? 6 : 1;
		return emptyDigest({
			levels,
			end: 2400,
			gold5: gold(0),
			objectives,
			...more,
			deaths: [...(more.deaths ?? []), [at, lost], [at + 5, lost + 1]],
		});
	});
/** Fights that tell the baron, the gold, the players up and the soul apart: 70 % with the soul. */
const others = [
	...later(500, []),
	...later(700, soul),
	...later(750, [], { gold5: gold(5) }),
	...later(731, [baron]),
	...later(800, [baron], { gold5: gold(5) }),
	...later(650, [], { deaths: [[1970, 10]] }),
];

test("what the elder adds to the log odds of a fight with level gold, whoever has it, apart from the soul that comes with it (#2073)", () => {
	// The soul's odds, 7 to 3, times e for blue's elder and over e for red's.
	const own = later(864, [...soul, elder(100)]);
	const both = [...others, ...own, ...later(462, [...soul, elder(200)])];
	const edge = elderEdge(both);
	expect(edge).toBeCloseTo(10_000, -3);
	expect(elderEdge([...others, ...own])).toBeCloseTo(10_000, -3);
	// 150 s after it the buff is gone: the fight is of the soul alone.
	const gone = later(700, [...soul, elder(100)], {}, 2101);
	expect(elderEdge([...both, ...gone])).toBeCloseTo(10_000, -3);
	const lone = later(0, [...soul, elder(100)]).map((game) => ({
		...game,
		deaths: game.deaths.slice(0, 1),
	}));
	expect(elderEdge([...both, ...lone])).toBe(edge);
});
