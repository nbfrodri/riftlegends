import { expect, test } from "vitest";
import { emptyDigest } from "./digest.fixtures.ts";
import {
	closingDefenders,
	closings,
	firstInhibitors,
	innerTowers,
} from "./timeline-leads.ts";
import type { GameDigest } from "./timelines.ts";

// What the pros do with a won fight or with the numbers (#2073).

/** Everyone at `level` from the first minute. */
const levelled = (level: number) =>
	Array.from({ length: 10 }, () => Array(level - 1).fill(60));
const levels = levelled(18);
/** At this level, the third player dead in a fight has 40 s left as it ends. */
const back40 = levelled(12);
const LANES = ["top", "mid", "bot"] as const;
/** Red's outer towers down early and `open` of its inner ones. */
const lanes = (open: number): GameDigest["turrets"] => [
	...LANES.map((lane): GameDigest["turrets"][number] => [900, 200, lane, 1]),
	...LANES.slice(0, open).map((lane): GameDigest["turrets"][number] => [
		1000,
		200,
		lane,
		2,
	]),
];
/** A fight that ends at `last` with `up` of red dead and none of blue. */
const fight = (last: number, up: number) =>
	Array.from({ length: up }, (_, i): [number, number] => [
		last - up + 1 + i,
		6 + i,
	]);

/** `n` fights won at `last`, `won` of which end the game 50 s later. */
const fights = (
	n: number,
	won: number,
	{ open = 0, up = 2, last = 1600, more = {} as Partial<GameDigest> } = {},
) =>
	Array.from({ length: n }, (_, index) =>
		emptyDigest({
			levels: back40,
			turrets: lanes(open),
			deaths: fight(last, up),
			winner: index < won ? 100 : 200,
			end: last + (index < won ? 50 : 400),
			...more,
		}),
	);

/** Odds of 1/9 with two up, no lane open and before 30:00; every other thing multiplies them by 3, four up by 9, and each 10 s more or less than 40 for the third dead to be back, by 2. */
const additive = [
	...fights(100, 10),
	...[1, 2, 3].flatMap((open) => fights(100, 25, { open })),
	...fights(100, 25, { up: 3 }),
	...fights(100, 50, { up: 4 }),
	...fights(100, 25, { last: 1900 }),
	...fights(100, 18, { up: 3, more: { levels: levelled(10) } }),
	...fights(100, 50, { up: 3, more: { levels } }),
];

test("the share of the fights won with the base shut that end the game, by lanes open, players up and minute, fitted with one effect each", () => {
	const { shares, perSecondBp } = closings(additive);
	const [early, late] = shares;
	const near = (share: number | undefined, percent: number) =>
		expect((share ?? 0) / 100).toBeCloseTo(percent, 0);
	near(early[0][0], 10);
	near(early[0][3], 25);
	near(early[1][0], 25);
	near(early[2][0], 50);
	near(late[0][0], 25);
	// No fight of these: an effect after another.
	near(early[2][2], 75);
	near(late[2][3], 90);
	// With three dead or more, by the seconds until the third is back.
	expect(perSecondBp / 10_000).toBeCloseTo(2 ** 0.1, 2);
});

/** Blue ends the game at 1640 after `up` of red fell by 1600: a nexus tower at 1626 and red's deaths at those seconds, of the players left. */
const ending = (up: number, after: readonly number[], more = {}) =>
	emptyDigest({
		levels,
		turrets: [...lanes(1), [1626, 200, "mid", 4], [1630, 200, "mid", 4]],
		deaths: [
			...fight(1600, up),
			...after.map((second, i): [number, number] => [second, 6 + up + i]),
		],
		winner: 100,
		end: 1640,
		...more,
	});

test("how many defenders die in the fights that end the game, by those up as the first nexus tower falls or dead since the fight", () => {
	const none = [
		[0, 0],
		[0, 0, 0],
		[0, 0, 0, 0],
		[0, 0, 0, 0, 0],
	];
	expect(closingDefenders([])).toEqual(none);
	const [one, two, three] = closingDefenders([
		ending(4, []),
		ending(4, [1628]),
		ending(3, [1629, 1640]),
		// Dead before the tower: he was there to defend.
		ending(3, [1620]),
		ending(2, []),
	]);
	expect(one).toEqual([1, 1]);
	expect(two).toEqual([0, 1, 1]);
	expect(three).toEqual([1, 0, 0, 0]);
	// Nobody up, a fight that does not end the game, and blue's own deaths.
	expect(closingDefenders([ending(5, [])])).toEqual(none);
	expect(closingDefenders([ending(4, [1628], { winner: 200 })])).toEqual(none);
	expect(
		closingDefenders([
			ending(4, [], { deaths: [...fight(1600, 4), [1628, 1]] }),
		])[0],
	).toEqual([1, 0]);
});

test("only the fights that can end it count: two deaths or more, two up, from 25:00, with no inhibitor of the loser down and with an outer tower down", () => {
	const found = closings(additive);
	const inhibitor: GameDigest["objectives"] = [[1400, "inhibitor", 100]];
	const out = [
		...fights(50, 50, { up: 1 }),
		...fights(50, 50, { last: 1490 }),
		...fights(50, 50, { more: { objectives: inhibitor } }),
		...fights(50, 50, { more: { turrets: [] } }),
		// Two dead each: nobody won it.
		...fights(50, 50, {
			more: { deaths: [...fight(1600, 2), [1601, 1], [1602, 2]] },
		}),
	];
	expect(closings([...additive, ...out])).toEqual(found);
	expect(closings([...additive, ...fights(50, 50)])).not.toEqual(found);
	// The game that ends later than 60 s after it was not closed by it.
	const slow = fights(50, 0, { more: { winner: 100, end: 1661 } });
	expect(closings([...additive, ...slow])).toEqual(
		closings([...additive, ...fights(50, 0)]),
	);
});

const game = (fields: Partial<GameDigest>) =>
	emptyDigest({ levels, turrets: lanes(1), winner: 200, ...fields });

test("the first inhibitors with the numbers and without the baron, by lanes open, out of the fights that end the game", () => {
	const deaths = fight(1600, 3);
	const taken: GameDigest["objectives"] = [[1630, "inhibitor", 100]];
	const [one, two] = firstInhibitors([game({ deaths, objectives: taken })]);
	// Two dead at 1599, five against three: with the numbers from the next second.
	expect(one).toEqual([1, 31]);
	expect(two).toEqual([0, 0]);
	// With the buff, 30 s after the baron, it is of the baron's sieges.
	const buffed: GameDigest["objectives"] = [[1500, "baron", 100], ...taken];
	expect(firstInhibitors([game({ deaths, objectives: buffed })])[0]).toEqual([
		0, 0,
	]);
	// A fight that ends the game has its own share, from its last death.
	const closed = game({ deaths, objectives: taken, winner: 100, end: 1650 });
	expect(firstInhibitors([closed])[0]).toEqual([0, 1]);
	const slow = game({ deaths, objectives: taken, winner: 100, end: 1670 });
	expect(firstInhibitors([slow])[0]).toEqual([1, 31]);
});

test("the inner towers without the baron, by second one stands exposed, with the numbers and without, from 15:00, 20:00, 25:00 and 30:00", () => {
	const turrets: GameDigest["turrets"] = [
		[1100, 200, "top", 1],
		[1300, 200, "top", 2],
	];
	const { even, numbers } = innerTowers([game({ turrets })]);
	expect(even).toEqual([
		[0, 99],
		[1, 101],
		[0, 0],
		[0, 0],
	]);
	expect(numbers.flat().every((count) => count === 0)).toBe(true);
	const fought = innerTowers([game({ turrets, deaths: fight(1250, 3) })]);
	const [, withNumbers] = fought.numbers;
	expect(withNumbers?.[0]).toBe(1);
	expect((withNumbers?.[1] ?? 0) + (fought.even[1]?.[1] ?? 0)).toBe(101);
	// From 30 s after a baron until its buff ends it is of the baron's.
	const baron: GameDigest["objectives"] = [[1200, "baron", 100]];
	expect(innerTowers([game({ turrets, objectives: baron })]).even).toEqual([
		[0, 99],
		[0, 30],
		[0, 0],
		[0, 0],
	]);
});
