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
const idle = { taken: 0, upSeconds: 0, perMinuteBp: 0 };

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

test("the takes and seconds up without a won fight before, by span, the first apart from the rest", () => {
	const { alone } = baronTimings([
		// First up 1200 to 1560; the next one from 1920 until the end at 2000.
		game({ end: 2000, objectives: [[1560, "baron", 200]] }),
	]);
	expect(alone.first).toEqual([
		{ taken: 0, upSeconds: 300, perMinuteBp: 0 },
		{ taken: 1, upSeconds: 60, perMinuteBp: 6321 },
		idle,
	]);
	expect(alone.later).toEqual([
		idle,
		idle,
		{ taken: 0, upSeconds: 80, perMinuteBp: 0 },
	]);
});

test("the 60 s after a won fight are out, takes and seconds; an even trade does not count", () => {
	const first = (deaths: GameDigest["deaths"]) =>
		baronTimings([
			game({ end: 1300, deaths, objectives: [[1250, "baron", 100]] }),
		]).alone.first[0];
	expect(first([[1220, 6]])).toEqual({
		taken: 0,
		upSeconds: 20,
		perMinuteBp: 0,
	});
	expect(
		first([
			[1220, 6],
			[1221, 1],
		]),
	).toMatchObject({ taken: 1, upSeconds: 50 });
});

test("what the winner of a fight takes with the baron up: the baron's share by span and margin, the first apart from the rest", () => {
	const { afterFight } = baronTimings([
		game({
			deaths: [
				[1300, 6],
				[1600, 6],
				[1601, 7],
			],
			objectives: [
				[1320, "tower", 100],
				[1340, "baron", 100],
				// The rival's and the ones after the window do not count.
				[1350, "tower", 200],
				[1390, "tower", 100],
				// The baron is down.
				[1650, "tower", 100],
			],
		}),
		game({
			deaths: [
				[1850, 1],
				[1851, 2],
				[1852, 3],
				[1853, 4],
			],
			objectives: [[1880, "baron", 200]],
		}),
	]);
	const { first, later } = afterFight;
	expect(first[0][0]).toEqual({ barons: 1, takes: 2, bp: 5000 });
	expect(first[1][1]).toEqual({ barons: 0, takes: 0, bp: 0 });
	expect(first[2][2]).toEqual({ barons: 1, takes: 1, bp: 10000 });
	expect(later.flat().every(({ takes }) => takes === 0)).toBe(true);
});

test("the second baron of a game counts among the rest", () => {
	const { afterFight } = baronTimings([
		game({
			deaths: [[1700, 6]],
			objectives: [
				[1300, "baron", 100],
				[1720, "baron", 100],
			],
		}),
	]);
	expect(afterFight.later[1][0]).toEqual({ barons: 1, takes: 1, bp: 10000 });
	expect(afterFight.first.flat().every(({ takes }) => takes === 0)).toBe(true);
});

test("with the base open the share is apart, and a nexus tower is not a choice about the baron", () => {
	const { afterFight } = baronTimings([
		game({
			deaths: [[1300, 6]],
			objectives: [
				[1250, "inhibitor", 100],
				[1320, "tower", 100],
			],
		}),
		game({
			deaths: [[1300, 6]],
			turrets: [[1320, 200, "mid", 4]],
			objectives: [[1320, "tower", 100]],
		}),
	]);
	expect(afterFight.open[0]).toEqual({ barons: 0, takes: 1, bp: 0 });
	expect(afterFight.first.flat().every(({ takes }) => takes === 0)).toBe(true);
});
