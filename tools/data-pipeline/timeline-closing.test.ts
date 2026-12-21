import { expect, test } from "vitest";
import {
	finalPushTurrets,
	inhibitorFights,
	openBaseDelays,
} from "./timeline-closing.ts";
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

test("counts the fights that start in the 30 s after an inhibitor from 25:00 whose owner lost at most one player in the 40 s before, and the seconds looked in (#1848)", () => {
	expect(
		inhibitorFights([
			game({
				end: 1900,
				objectives: [
					// Before 25:00: no count.
					[1400, "inhibitor", 100],
					// Red lost one player 20 s before: counts, with a fight of
					// three that starts 10 s after it.
					[1600, "inhibitor", 100],
					// Red lost two in the 40 s before: no count.
					[1800, "inhibitor", 100],
					// 10 s before the end: counts 10 s.
					[1890, "inhibitor", 200],
				],
				deaths: [
					[1580, 6],
					[1610, 7],
					[1615, 2],
					[1625, 8],
					[1770, 9],
					[1775, 10],
				],
			}),
		]),
	).toEqual({ fights: 1, seconds: 40 });
});

test("takes the delays from a won fight's last death to the winner's first objective within 60 s with the loser's base open, by 5-second span (#1848)", () => {
	const delays = openBaseDelays([
		game({
			objectives: [
				[1500, "inhibitor", 100],
				// 7 s after the first fight: the second span.
				[1617, "tower", 100],
				// 1 s after the third: the first span.
				[1901, "tower", 100],
			],
			deaths: [
				// Blue wins 2–0 at 26:50 with red's top inhibitor down.
				[1605, 6],
				[1610, 7],
				// A trade 1–1: no winner.
				[1700, 1],
				[1705, 8],
				// Blue wins 1–0 after red's inhibitor is back (300 s): closed.
				[1850, 9],
				// Red wins 1–0 but blue's base is closed.
				[1880, 3],
				// Blue again; the inhibitor is back, closed too.
				[1900, 10],
			],
		}),
		game({
			objectives: [
				[1500, "inhibitor", 100],
				[1530, "tower", 100],
			],
			// Blue wins at 25:10; first objective 20 s later.
			deaths: [[1510, 6]],
		}),
	]);
	expect(delays).toHaveLength(12);
	expect(delays.slice(0, 5)).toEqual([0, 1, 0, 1, 0]);
	expect(delays.reduce((a, b) => a + b, 0)).toBe(2);
});

test("counts the loser's base turrets standing in an opened lane a minute before the end of a game with its base open, and those that fell by the end (#1848)", () => {
	expect(
		finalPushTurrets([
			game({
				end: 2000,
				winner: 100,
				objectives: [[1800, "inhibitor", 100]],
				turrets: [
					// Top: inner down, base down at 30:00, before the last minute.
					[1500, 200, "top", 2],
					[1800, 200, "top", 3],
					// Mid: inner down, base falls in the last minute.
					[1600, 200, "mid", 2],
					[1980, 200, "mid", 3],
					// Bot: inner down, base stands to the end.
					[1700, 200, "bot", 2],
				],
			}),
			// Without an inhibitor of red down a minute before the end: no count.
			game({
				end: 2000,
				turrets: [
					[1600, 200, "mid", 2],
					[1980, 200, "mid", 3],
				],
			}),
		]),
	).toEqual({ fell: 1, standing: 2 });
});
