import { expect, test } from "vitest";
import { earlyPlates } from "./timeline-early-plates.ts";
import { emptyPlayers } from "./timeline-players.ts";
import type { GameDigest } from "./timelines.ts";

const game = (fields: Partial<GameDigest> = {}): GameDigest => ({
	end: 2000,
	winner: 100,
	deaths: [],
	kills: [],
	grubs: [],
	turrets: [],
	levels: Array.from({ length: 10 }, () => []),
	objectives: [],
	gold14: null,
	plates: [],
	gold5: [],
	goldEnd: null,
	players: emptyPlayers(),
	...fields,
});

test("a group of plates counts once, by its span and the plates off before it, with what it took (#2028)", () => {
	const { side, mid } = earlyPlates([
		game({
			plates: [
				// Blue takes one of top at 6:00, two 20 s apart at 12:00.
				["top", 100, 360],
				["top", 100, 720],
				["top", 100, 740],
				// Red takes one of mid at 14:10.
				["mid", 200, 850],
				// From 15:00 the pushes and sieges count them.
				["bot", 100, 900],
			],
		}),
	]);
	expect(side.rate[1]?.[0]?.[0]).toBe(1);
	expect(side.rate[3]?.[1]?.[0]).toBe(1);
	expect(side.plates[0]?.[0]).toEqual([1, 0, 0, 0, 0]);
	expect(side.plates[1]?.[1]).toEqual([0, 1, 0, 0]);
	expect(mid.rate[4]?.[0]?.[0]).toBe(1);
	expect(mid.plates[2]?.[0]).toEqual([1, 0, 0, 0, 0]);
	const groups = [side, mid].flatMap(({ rate }) =>
		rate.flatMap((span) => span.map(([n]) => n)),
	);
	expect(groups.reduce((sum, n) => sum + n, 0)).toBe(3);
});

test("a tower stands to lose plates from 2:00 until it falls, by the plates off it (#2028)", () => {
	const { side, mid } = earlyPlates([
		game({
			turrets: [[600, 200, "top", 1]],
			plates: [
				["top", 100, 300],
				["top", 100, 580],
				["top", 100, 585],
				["top", 100, 590],
				["top", 100, 600],
				// Of the inner tower, no longer the outer one's.
				["top", 100, 700],
			],
		}),
	]);
	const seconds = (lanes: typeof side) =>
		lanes.rate.map((span) => span.reduce((sum, [, n]) => sum + n, 0));
	// Three towers of top and bot stand to 15:00 and red's top one to 10:00.
	expect(seconds(side)).toEqual([
		4 * 180,
		4 * 180,
		3 * 180 + 121,
		3 * 180,
		180,
	]);
	expect(seconds(mid)).toEqual([360, 360, 360, 360, 120]);
	// The last group takes the four plates left, the fifth with the tower.
	expect(side.plates[0]?.[1]).toEqual([0, 0, 0, 1]);
	expect(side.rate[2]?.[1]?.[0]).toBe(1);
});

test("a game that ends early stops counting (#2028)", () => {
	const { mid } = earlyPlates([game({ end: 400 })]);
	expect(mid.rate.map((span) => span[0]?.[1])).toEqual([360, 202, 0, 0, 0]);
});
