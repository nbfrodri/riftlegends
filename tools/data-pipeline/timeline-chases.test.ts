import { expect, test } from "vitest";
import { chases } from "./timeline-chases.ts";
import { emptyPlayers } from "./timeline-players.ts";
import type { GameDigest } from "./timelines.ts";

/** Everyone at level 18 from the first minute: a death at 20:00 lasts 55 s. */
const late = Array.from({ length: 10 }, () =>
	Array.from({ length: 17 }, () => 60),
);
const game = (deaths: GameDigest["deaths"]): GameDigest => ({
	end: 2400,
	winner: 100,
	deaths,
	kills: [],
	grubs: [],
	turrets: [],
	levels: late,
	objectives: [],
	gold14: null,
	plates: [],
	gold5: [],
	goldEnd: null,
	players: emptyPlayers(),
});
const none = { fights: 0, more: 0, bp: 0 };

/** Red loses 1 to `down` at 20:00, then what follows 30 s later. */
const after = (down: number, ...then: [number, number][]) =>
	chases([
		game([
			...Array.from({ length: down }, (_, i): [number, number] => [
				1200,
				6 + i,
			]),
			...then,
		]),
	]);

test("the fights a side starts with two more players up and wins, by its lead, and those that kill two or more (#1983)", () => {
	expect(after(2, [1230, 8])).toEqual({
		two: { fights: 1, more: 0, bp: 0 },
		three: none,
	});
	expect(after(2, [1230, 8], [1236, 9])).toEqual({
		two: { fights: 1, more: 1, bp: 10_000 },
		three: none,
	});
	expect(after(3, [1230, 9], [1236, 10])).toEqual({
		two: none,
		three: { fights: 1, more: 1, bp: 10_000 },
	});
});

test("a lead of one, a fight the side behind wins and the last player standing are no chase of two", () => {
	const empty = { two: none, three: none };
	expect(after(1, [1230, 7])).toEqual(empty);
	expect(after(2, [1230, 1])).toEqual(empty);
	expect(after(4, [1230, 10])).toEqual(empty);
	// Everyone is back.
	expect(after(2, [1290, 8])).toEqual(empty);
});

test("only from 14:00", () => {
	expect(
		chases([
			game([
				[800, 6],
				[800, 7],
				[820, 8],
			]),
		]),
	).toEqual({ two: none, three: none });
});
