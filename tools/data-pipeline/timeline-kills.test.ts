import { expect, test } from "vitest";
import { laneKills, specialKills } from "./timeline-kills.ts";
import { emptyPlayers } from "./timeline-players.ts";
import type { GameDigest, Kill } from "./timelines.ts";

/** A kill off the lanes at `second`: what these counts read has no place. */
const kill = (
	second: number,
	victim: number,
	killer: number,
	assists: number[] = [],
): Kill => [second, victim, killer, assists, 7000, 7000, 0];

const game = (kills: Kill[]): GameDigest => ({
	end: 2000,
	winner: 100,
	deaths: kills.map(([second, victim]) => [second, victim]),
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

// Participants 1-5 are blue's top, jungle, mid, bot and support; 6-10 red's.
test("a shutdown is the kill of a player with three kills or more since his last death, as the simulation pays it (K25)", () => {
	const spree = (count: number, from: number) =>
		Array.from({ length: count }, (_, i) => kill(from + i, 7, 3));
	const { shutdowns } = specialKills([
		// Two kills: no shutdown. Three: one, and none for his next death.
		game([...spree(2, 100), kill(200, 3, 8)]),
		game([...spree(3, 100), kill(200, 3, 8), kill(300, 3, 8)]),
		// An execution pays nobody, but it ends the streak.
		game([...spree(3, 100), kill(200, 3, 0), kill(300, 3, 8)]),
	]);
	expect(shutdowns).toEqual({
		games: 3,
		per100: 33,
		p10: 0,
		p50: 0,
		p90: 1,
		withBp: 3333,
	});
});

test("a streak grows with each kill and ends with his death, also an execution (K27)", () => {
	const spree = (count: number, from: number) =>
		Array.from({ length: count }, (_, i) => kill(from + i, 7, 3));
	const { streaks } = specialKills([
		game([...spree(4, 100), kill(200, 3, 8), ...spree(4, 300)]),
		game([...spree(5, 100), kill(200, 3, 0), ...spree(2, 300)]),
		game(spree(6, 100)),
		game(spree(7, 100)),
	]);
	expect(streaks).toEqual({ games: 4, fiveBp: 7500, sevenBp: 2500 });
});

test("an ace is the rival's kill that leaves the five of a side dead at its second, by the simulation's death timer (K26)", () => {
	const four = [1, 2, 3, 4].map((victim, i) => kill(1500 + i, victim, 6));
	const { aces } = specialKills([
		// The fifth in the fight, and again once they are all back.
		game([
			...four,
			kill(1505, 5, 6),
			...[1, 2, 3, 4, 5].map((victim, i) => kill(1900 + i, victim, 7)),
		]),
		// The first one is back before the last falls.
		game([...four, kill(1600, 5, 6)]),
		// Two in one second: only the one that makes five.
		game([...four.slice(0, 3), kill(1505, 4, 6), kill(1505, 5, 7)]),
		// The last one falls to no rival.
		game([...four, kill(1505, 5, 0)]),
	]);
	expect(aces).toEqual({ games: 4, total: 3, withBp: 5000 });
});

test("an unassisted kill of a top or a mid counts whoever its victim is (K24)", () => {
	const { unassisted } = specialKills([
		game([
			kill(100, 6, 1),
			kill(200, 9, 3),
			// With help, by a jungler or an execution: none.
			kill(300, 6, 1, [2]),
			kill(400, 6, 2),
			kill(500, 6, 0),
		]),
	]);
	expect(unassisted).toEqual({ games: 1, per100: 200, p10: 2, p50: 2, p90: 2 });
});

test("a lane kill is a laner killed from 2:00 to 14:00 by the laners of his lane alone", () => {
	expect(
		laneKills([
			game([
				kill(120, 6, 1),
				kill(300, 8, 3),
				kill(310, 9, 4, [5]),
				kill(320, 10, 5),
				// Too early, too late, by a visitor or with one, and an execution.
				kill(119, 6, 1),
				kill(840, 6, 1),
				kill(400, 6, 3),
				kill(410, 8, 3, [2]),
				kill(420, 7, 1),
				kill(430, 6, 0),
			]),
		]),
	).toEqual([1, 1, 2]);
});

test("who takes the next kill, by his kills so far and his role", () => {
	const { weights } = specialKills([
		game([
			kill(100, 1, 9),
			...Array.from({ length: 6 }, (_, i) => kill(200 + i, 6, 3)),
			// An execution counts for nobody.
			kill(300, 6, 0),
			kill(400, 1, 8),
		]),
	]);
	expect(weights.kills).toHaveLength(8);
	expect(weights.kills[0]).toBe(1000);
	expect(weights.shares).toEqual({
		top: 0,
		jungle: 0,
		mid: 8750,
		bot: 1250,
		support: 0,
	});
});
