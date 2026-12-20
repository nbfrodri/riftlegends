import { expect, test } from "vitest";
import { laneTowers } from "./timeline-lane-towers.ts";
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

test("each outer and inner tower counts its fall and the seconds it stood exposed in each 5-minute span from 15:00, the last one open (#1478)", () => {
	const { outer, inner } = laneTowers([
		game({
			end: 2000,
			turrets: [
				// Red's top outer falls at 16:40: its inner stands exposed from
				// then and falls at 21:40.
				[1000, 200, "top", 1],
				[1300, 200, "top", 2],
				// A base tower is neither.
				[1500, 200, "top", 3],
				// Blue's mid outer falls at 26:40; its inner stands to the end.
				[1600, 100, "mid", 1],
			],
		}),
	]);
	// Six outer towers from 15:00 (900 s): four stand to the end (2000 s),
	// red's top falls at 1000 and blue's mid at 1600.
	expect(outer).toEqual([
		[1, 4 * 300 + 100 + 300],
		[0, 4 * 300 + 300],
		[1, 4 * 300 + 100],
		[0, 4 * 200],
		[0, 0],
	]);
	// Red's top inner stands exposed from 1000 to 1300, blue's mid from 1600
	// to the end.
	expect(inner).toEqual([
		[0, 200],
		[1, 100],
		[0, 200],
		[0, 200],
		[0, 0],
	]);
});
