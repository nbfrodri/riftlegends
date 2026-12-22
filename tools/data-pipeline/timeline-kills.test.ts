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
