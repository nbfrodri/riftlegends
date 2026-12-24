import { expect, test } from "vitest";
import { fullTeams } from "./timeline-full-teams.ts";
import { emptyPlayers } from "./timeline-players.ts";
import type { GameDigest, TimelineGame } from "./timelines.ts";

/** Everyone at level 18 from the first minute: a death at 20:00 lasts 55 s. */
const late = Array.from({ length: 10 }, () =>
	Array.from({ length: 17 }, () => 60),
);
const river = [6000, 9000] as const;
const jungle = [3800, 7900] as const;

/** A game of `league` with deaths of `[second, player]`, all at `place`. */
const game = (
	deaths: GameDigest["deaths"],
	place: readonly [number, number] = river,
	league = "LCK",
): TimelineGame => ({
	id: "",
	league,
	digest: {
		end: 2400,
		winner: 100,
		deaths,
		kills: deaths.map(([second, pid]) => [second, pid, 0, [], ...place, 0]),
		grubs: [],
		turrets: [],
		levels: late,
		objectives: [],
		gold14: null,
		plates: [],
		gold5: [],
		goldEnd: null,
		players: emptyPlayers(),
	},
});
const pair = (second: number): GameDigest["deaths"] => [
	[second, 1],
	[second + 5, 6],
];
const fights = (...games: TimelineGame[]) => fullTeams(games).leagues.LCK;

test("the fights of two or more deaths from 14:00 that start with the ten up (#1898)", () => {
	expect(fights(game(pair(840)))?.fights).toBe(1);
	expect(fights(game(pair(839)))?.fights).toBe(0);
	// A death alone is no fight.
	expect(fights(game([[1500, 1]]))?.fights).toBe(0);
	// The second starts with two of the first still down; the third, with everyone back.
	expect(
		fights(game([...pair(1500), ...pair(1530), ...pair(1700)]))?.fights,
	).toBe(2);
	// One player still down is enough.
	expect(fights(game([[1500, 1], ...pair(1530)]))?.fights).toBe(0);
});

test("a fight in the jungle counts only from 20:00", () => {
	expect(fights(game(pair(1199), jungle))?.fights).toBe(0);
	expect(fights(game(pair(1200), jungle))?.fights).toBe(1);
});

test("adds the fights of a game and their square to its league", () => {
	const two = [...pair(1500), ...pair(1700)];
	expect(
		fullTeams([
			game(two),
			game(pair(1500)),
			game([], river, "LEC"),
			game(two, river, "CBLOL"),
		]).leagues,
	).toEqual({
		CBLOL: { fights: 2, squares: 4 },
		LCK: { fights: 3, squares: 5 },
		LEC: { fights: 0, squares: 0 },
	});
});

test("counts which fights from 14:00 are in the jungle, by their first death", () => {
	expect(
		fullTeams([
			game([...pair(800), ...pair(900), ...pair(1500)], jungle),
			game([...pair(1500), ...pair(1540)]),
		]).zones,
	).toEqual({ fights: 4, jungle: 2, bp: 5000 });
});
