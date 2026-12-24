import { expect, test } from "vitest";
import {
	respawnTime,
	coreRules as rules,
} from "../../packages/core/pipeline.ts";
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
		{ taken: 0, upSeconds: 299, perMinuteBp: 0 },
		{ taken: 1, upSeconds: 61, perMinuteBp: 6260 },
		idle,
	]);
	expect(alone.later).toEqual([
		idle,
		idle,
		{ taken: 0, upSeconds: 80, perMinuteBp: 0 },
	]);
});

test("a take at exactly 25:00 or 30:00 is of the span that starts there, as in the simulation", () => {
	const at = (second: number) =>
		baronTimings([
			game({ end: 2000, objectives: [[second, "baron", 100]] }),
		]).alone.first.map(({ taken }) => taken);
	expect(at(25 * 60 - 1)).toEqual([1, 0, 0]);
	expect(at(25 * 60)).toEqual([0, 1, 0]);
	expect(at(30 * 60)).toEqual([0, 0, 1]);
});

test("while the winner of the last fight has more players up, for 60 s at most, the takes and seconds are out", () => {
	const alone = (own: Partial<GameDigest>) =>
		baronTimings([
			game({ end: 1300, objectives: [[1250, "baron", 100]], ...own }),
		]).alone.first[0];
	// At level 1 he is back in 11 s, before the baron falls.
	const back = respawnTime(rules.deathTimer, 1, 1220) - 1220;
	expect(back).toBeLessThan(30);
	expect(alone({ deaths: [[1220, 6]] })).toMatchObject({
		taken: 1,
		upSeconds: 50 - (back - 1),
	});
	// At level 18 it falls with him still down.
	expect(alone({ deaths: [[1220, 6]], levels: late })).toEqual({
		taken: 0,
		upSeconds: 20,
		perMinuteBp: 0,
	});
	// An even trade leaves nobody ahead.
	expect(
		alone({
			deaths: [
				[1220, 6],
				[1221, 1],
			],
			levels: late,
		}),
	).toMatchObject({ taken: 1, upSeconds: 50 });
});

test("the minute after a lone kill, while its side has more players up, is apart: takes and seconds, whoever takes it (#1982)", () => {
	const first = (own: Partial<GameDigest>) =>
		baronTimings([game({ end: 1300, levels: late, ...own })]).afterPick
			.first[0];
	const lone: GameDigest["deaths"] = [[1220, 6]];
	expect(first({ deaths: lone, objectives: [[1250, "baron", 100]] })).toEqual({
		taken: 1,
		upSeconds: 30,
		perMinuteBp: 8647,
	});
	expect(
		first({ deaths: lone, objectives: [[1250, "baron", 200]] }),
	).toMatchObject({ taken: 1 });
	// Two deaths are a fight; 60 s is the most.
	expect(
		first({
			deaths: [...lone, [1221, 7]],
			objectives: [[1250, "baron", 100]],
		}),
	).toEqual(idle);
	expect(first({ deaths: lone, end: 1400 })?.upSeconds).toBeLessThanOrEqual(60);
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

test("what the winner of a fight takes with the baron up: the baron's share by span and players up over the rival, the first apart from the rest", () => {
	const { afterFight } = baronTimings([
		game({
			levels: late,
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
			levels: late,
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

test("the lead is the players up over the rival as it takes, not the kills of the fight", () => {
	const takes = (deaths: GameDigest["deaths"], levels = late) =>
		baronTimings([
			game({ end: 1500, deaths, levels, objectives: [[1340, "baron", 100]] }),
		]).afterFight.first[0].map(({ takes }) => takes);
	// Won 3 for 0, but two of them are back: one more player up.
	const mixed = late.map((ups, i) => (i === 6 || i === 7 ? [] : ups));
	expect(
		takes(
			[
				[1300, 6],
				[1301, 7],
				[1302, 8],
			],
			mixed,
		),
	).toEqual([1, 0, 0]);
	// A rival was down from before, and one of his own.
	expect(
		takes([
			[1290, 7],
			[1291, 1],
			[1310, 6],
		]),
	).toEqual([1, 0, 0]);
	// Won 1 for 0 with a rival down from before: two more up.
	expect(
		takes([
			[1290, 7],
			[1310, 6],
		]),
	).toEqual([0, 1, 0]);
	// The rival is level again: his numbers are over and it is no conversion.
	expect(takes([[1300, 6]], [])).toEqual([0, 0, 0]);
});

test("a take in the minute of two won fights counts once, for the last of them", () => {
	const cells = (second: number, team: 100 | 200) =>
		baronTimings([
			game({
				end: 1500,
				levels: late,
				deaths: [
					[1300, 6],
					[second, team === 100 ? 7 : 1],
				],
				objectives: [[1340, "baron", 100]],
			}),
		]).afterFight.first[0].map(({ takes }) => takes);
	expect(cells(1320, 100)).toEqual([0, 1, 0]);
	// The last one is the rival's: not a take of its winner.
	expect(cells(1320, 200)).toEqual([0, 0, 0]);
});

test("the second baron of a game counts among the rest", () => {
	const { afterFight } = baronTimings([
		game({
			levels: late,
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
			levels: late,
			deaths: [[1300, 6]],
			objectives: [
				[1250, "inhibitor", 100],
				[1320, "tower", 100],
			],
		}),
		game({
			levels: late,
			deaths: [[1300, 6]],
			turrets: [[1320, 200, "mid", 4]],
			objectives: [[1320, "tower", 100]],
		}),
	]);
	expect(afterFight.open[0]).toEqual({ barons: 0, takes: 1, bp: 0 });
	expect(afterFight.first.flat().every(({ takes }) => takes === 0)).toBe(true);
});
