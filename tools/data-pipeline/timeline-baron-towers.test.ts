import { expect, test } from "vitest";
import { emptyDigest as game } from "./digest.fixtures.ts";
import { baronTowers } from "./timeline-baron-towers.ts";
import type { GameDigest } from "./timelines.ts";

// The outer and inner towers with the baron's buff (#2027). Blue takes the
// baron at 25:00: its buff counts from 25:30 to 27:59.

const BARON: GameDigest["objectives"] = [[1500, "baron", 100]];
/** Red's top outer is down before the baron. */
const topOuter: GameDigest["turrets"][number] = [1000, 200, "top", 1];
const count = (fields: Partial<GameDigest>) =>
	baronTowers([game({ end: 2000, objectives: BARON, ...fields })]);
const none = [0, 0];

test("a tower counts the seconds it stands in reach of a team with the buff from 30 s after the baron, an inner one by the lanes open, and its fall", () => {
	const { outer, inner } = count({
		turrets: [topOuter, [1540, 200, "mid", 1], [1560, 200, "top", 2]],
	});
	// Bot's stands all 150 s, mid's until 25:40.
	expect(outer).toEqual([1, 150 + 11]);
	expect(inner).toEqual([
		// Top's until it falls at 26:00, and mid's from 25:41.
		[1, 31 + 20],
		// Mid's alone, with top open.
		[0, 119],
		none,
	]);
});

test("a tower counts nothing without the buff, in the 30 s after the baron or with the numbers", () => {
	const turrets: GameDigest["turrets"] = [topOuter, [1529, 200, "top", 2]];
	expect(count({ turrets, objectives: [] }).outer).toEqual(none);
	expect(count({ turrets }).inner[0]).toEqual(none);
	// Red's five fall at 26:00.
	const deaths = [6, 7, 8, 9, 10].map((pid): [number, number] => [1560, pid]);
	const levels = Array.from({ length: 10 }, () => Array(17).fill(60));
	const { inner, innerBySpan } = count({ turrets: [topOuter], deaths, levels });
	expect(inner[0]?.[1]).toBeLessThan(150);
	expect(inner[0]?.[1]).toBeGreaterThanOrEqual(31);
	// Those with the numbers have a count of their own.
	const seconds = (rates: readonly number[][]) =>
		rates.reduce((sum, [, of = 0]) => sum + of, 0);
	expect(seconds(innerBySpan.even)).toBe(inner[0]?.[1]);
	expect(seconds(innerBySpan.even) + seconds(innerBySpan.numbers)).toBe(150);
});

test("an inner tower counts from 20:00, 25:00 and 30:00 apart", () => {
	const { innerBySpan } = count({
		// The buff counts from 29:10 to 31:39.
		objectives: [[1720, "baron", 100]],
		turrets: [topOuter, [1810, 200, "top", 2]],
	});
	expect(innerBySpan).toEqual({
		even: [none, [0, 50], [1, 11]],
		numbers: [none, none, none],
	});
});

test("a fight won with the buff and an inner tower exposed counts whether one falls in 60 s, and a second one", () => {
	const deaths: GameDigest["deaths"] = [
		[1550, 6],
		[1555, 7],
	];
	const midOuter: GameDigest["turrets"][number] = [1100, 200, "mid", 1];
	const after = (...falls: GameDigest["turrets"]) => {
		const { afterFight, second } = count({
			deaths,
			turrets: [topOuter, midOuter, ...falls],
		});
		return { afterFight, second };
	};
	expect(after()).toEqual({
		afterFight: [[0, 1], none, none],
		second: [none, none],
	});
	expect(after([1615, 200, "top", 2])).toEqual({
		afterFight: [[1, 1], none, none],
		second: [[0, 1], none],
	});
	expect(after([1600, 200, "top", 2], [1615, 200, "mid", 2]).second[0]).toEqual(
		[1, 1],
	);
	// After the 60 s it does not follow the fight.
	expect(after([1616, 200, "top", 2]).afterFight[0]).toEqual([0, 1]);
	// With top open before the fight, only mid's is left.
	expect(after([1540, 200, "top", 2], [1600, 200, "mid", 2])).toEqual({
		afterFight: [none, [1, 1], none],
		second: [none, [0, 1]],
	});
});

test("a lone kill, a fight lost or one without an inner tower exposed counts nowhere", () => {
	const fight = (deaths: GameDigest["deaths"], turrets = [topOuter]) =>
		count({ deaths, turrets }).afterFight[0];
	expect(fight([[1550, 6]])).toEqual(none);
	expect(
		fight([
			[1550, 1],
			[1555, 2],
		]),
	).toEqual(none);
	expect(
		fight(
			[
				[1550, 6],
				[1555, 7],
			],
			[],
		),
	).toEqual(none);
});
