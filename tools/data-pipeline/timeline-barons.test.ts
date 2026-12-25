import { expect, test } from "vitest";
import { baronTimings } from "./timeline-barons.ts";
import { emptyPlayers } from "./timeline-players.ts";
import type { GameDigest } from "./timelines.ts";

const game = (own: Partial<GameDigest>): GameDigest => ({
	end: 2400,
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
	...own,
});
/** Everyone at level 18 from the first minute: a death at 20:00 lasts 55 s. */
const late = Array.from({ length: 10 }, () =>
	Array.from({ length: 17 }, () => 60),
);

// The packaged rules: the baron spawns at 20:00 and 6:00 after each take.
test("the barons of a game: none, one, up to five or more (#1254)", () => {
	const barons = (n: number) =>
		game({
			end: 6000,
			objectives: Array.from({ length: n }, (_, i) => [
				1300 + 400 * i,
				"baron",
				100,
			]),
		});
	expect(baronTimings([0, 1, 1, 2, 5, 7].map(barons)).perGame).toEqual([
		1, 2, 1, 0, 0, 2,
	]);
});

test("the fights won with the baron up and the barons their winner takes within 60 s, each once, for the last of them (#1982)", () => {
	const { won } = baronTimings([
		game({
			levels: late,
			deaths: [
				// Before the baron.
				[1100, 6],
				// Won by two, then a lone kill: the baron is of the lone kill.
				[1300, 6],
				[1301, 7],
				[1330, 8],
				// With the baron down.
				[1500, 6],
				// Even.
				[1800, 6],
				[1801, 1],
				// Won by blue; the rival takes it.
				[2000, 6],
			],
			objectives: [
				[1340, "baron", 100],
				[2020, "baron", 200],
			],
		}),
	]);
	expect(won).toEqual({
		lone: { fights: 2, barons: 1, bp: 5000 },
		more: { fights: 1, barons: 0, bp: 0 },
	});
});
