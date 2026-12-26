import { expect, test } from "vitest";
import {
	respawnTime,
	coreRules as rules,
} from "../../packages/core/pipeline.ts";
import { emptyDigest } from "./digest.fixtures.ts";
import { baronTakes, sameTeamBarons } from "./timeline-baron-takes.ts";
import type { GameDigest } from "./timelines.ts";

/** Everyone at level 18 from the first minute: a death at 20:00 lasts 55 s. */
const late = Array.from({ length: 10 }, () =>
	Array.from({ length: 17 }, () => 60),
);
const digest = (own: Partial<GameDigest>) =>
	emptyDigest({ end: 2400, levels: late, ...own });
const idle = { taken: 0, upSeconds: 0, perMinuteBp: 0 };

/** The takes a minute of one game, the first baron's by span. */
const first = (kind: "quiet" | "picked", own: Partial<GameDigest>) =>
	baronTakes([digest(own)])[kind].first;

// The packaged rules: the baron spawns at 20:00 and 6:00 after each take.
test("the takes and seconds up away from a won fight, by span, the first apart from the rest (#2005)", () => {
	// First up 1200 to 1560; the next one from 1920 until the end at 2000.
	const { quiet } = baronTakes([
		digest({ end: 2000, objectives: [[1560, "baron", 200]] }),
	]);
	expect(quiet.first).toEqual([
		{ taken: 0, upSeconds: 59, perMinuteBp: 0 },
		{ taken: 0, upSeconds: 180, perMinuteBp: 0 },
		{ taken: 0, upSeconds: 60, perMinuteBp: 0 },
		{ taken: 1, upSeconds: 61, perMinuteBp: 6260 },
		idle,
	]);
	expect(quiet.later).toEqual([
		idle,
		{ taken: 0, upSeconds: 80, perMinuteBp: 0 },
	]);
});

test("a take at the second a span starts is of that span, as in the simulation", () => {
	const at = (second: number) =>
		first("quiet", { objectives: [[second, "baron", 100]] }).map(
			({ taken }) => taken,
		);
	expect(at(21 * 60 - 1)).toEqual([1, 0, 0, 0, 0]);
	expect(at(21 * 60)).toEqual([0, 1, 0, 0, 0]);
	expect(at(24 * 60)).toEqual([0, 0, 1, 0, 0]);
	expect(at(25 * 60)).toEqual([0, 0, 0, 1, 0]);
	expect(at(30 * 60)).toEqual([0, 0, 0, 0, 1]);
});

test("the 60 s after a team fight are its winner's, level again or not, if it left him with more players up", () => {
	const quiet = (own: Partial<GameDigest>) =>
		first("quiet", { end: 1259, ...own })[0];
	const fight: GameDigest["deaths"] = [
		[1210, 6],
		[1211, 7],
	];
	// Up from 1201 to 1211: the rest is the fight's.
	expect(quiet({ deaths: fight })?.upSeconds).toBe(11);
	// At level 1 they are back in a few seconds, and it is still the fight's.
	expect(respawnTime(rules.deathTimer, 1, 1211)).toBeLessThan(1240);
	expect(
		quiet({
			deaths: fight,
			levels: Array.from({ length: 10 }, () => []),
			objectives: [[1250, "baron", 100]],
		}),
	).toEqual({ taken: 0, upSeconds: 11, perMinuteBp: 0 });
	// An even trade leaves nobody ahead.
	expect(
		quiet({
			deaths: [
				[1210, 6],
				[1211, 1],
			],
		})?.upSeconds,
	).toBe(59);
	// Nor does a fight won by one with three of his own down from the last one,
	// which was the rival's up to 1211.
	expect(
		quiet({
			deaths: [[1190, 1], [1190, 2], [1190, 3], ...fight],
		})?.upSeconds,
	).toBe(48);
});

test("the minute after a lone kill, while its side has more players up, is apart: takes and seconds, whoever takes it (#1982)", () => {
	const lone: GameDigest["deaths"] = [[1220, 6]];
	const picked = (own: Partial<GameDigest>) =>
		first("picked", { end: 1259, ...own })[0];
	expect(picked({ deaths: lone, objectives: [[1250, "baron", 100]] })).toEqual({
		taken: 1,
		upSeconds: 30,
		perMinuteBp: 8647,
	});
	expect(
		picked({ deaths: lone, objectives: [[1250, "baron", 200]] }),
	).toMatchObject({ taken: 1 });
	// Two deaths are a fight.
	expect(
		picked({
			deaths: [...lone, [1221, 7]],
			objectives: [[1250, "baron", 100]],
		}),
	).toEqual(idle);
	// The rest of the minute, once he is back, is quiet.
	const both = baronTakes([
		digest({
			end: 1259,
			deaths: lone,
			levels: Array.from({ length: 10 }, () => []),
		}),
	]);
	const back = respawnTime(rules.deathTimer, 1, 1220) - 1220;
	expect(both.picked.first[0].upSeconds).toBe(back - 1);
	expect(both.quiet.first[0].upSeconds).toBe(59 - (back - 1));
});

test("the team fights won with the baron up, by the players up over the rival at its last death, and the barons their winner takes in 60 s (#2005)", () => {
	const { fights } = baronTakes([
		digest({
			deaths: [
				// Before the baron.
				[1100, 6],
				[1101, 7],
				// Two up at 21:40, and its winner takes it once they are level.
				[1300, 6],
				[1301, 7],
			],
			levels: Array.from({ length: 10 }, () => []),
			objectives: [[1361, "baron", 100]],
		}),
		// Three up, and the rival takes it; a lone kill is no team fight.
		digest({
			deaths: [
				[1300, 1],
				[1301, 2],
				[1302, 3],
				[1500, 1],
			],
			objectives: [[1330, "baron", 100]],
		}),
		// The later one, four up.
		digest({
			deaths: [
				[1900, 1],
				[1901, 2],
				[1902, 3],
				[1903, 4],
			],
			objectives: [
				[1500, "baron", 100],
				[1940, "baron", 200],
			],
		}),
	]);
	expect(fights.first.map((row) => row[1])).toEqual([
		[0, 0],
		[1, 1],
		[0, 0],
		[0, 0],
		[0, 0],
	]);
	expect(fights.first.map((row) => row[2])[1]).toEqual([0, 1]);
	expect(fights.first.flat().reduce((sum, [, all]) => sum + all, 0)).toBe(2);
	expect(fights.later).toEqual([
		[0, 0],
		[0, 0],
		[1, 1],
	]);
});

test("a fight that ends the game in its minute, or one with the rival's base open, is no choice about the baron", () => {
	const deaths: GameDigest["deaths"] = [
		[1300, 6],
		[1301, 7],
	];
	const all = (own: Partial<GameDigest>) =>
		baronTakes([digest({ deaths, ...own })])
			.fights.first.flat()
			.reduce((sum, [, n]) => sum + n, 0);
	expect(all({})).toBe(1);
	expect(all({ end: 1361 })).toBe(0);
	expect(all({ end: 1362 })).toBe(1);
	// The loser of the fight won the game: it is one.
	expect(all({ end: 1361, winner: 200 })).toBe(1);
	expect(all({ objectives: [[1290, "inhibitor", 100]] })).toBe(0);
});

test("a baron in the minute of two won fights is of the last of them", () => {
	const { fights } = baronTakes([
		digest({
			deaths: [
				[1300, 6],
				[1301, 7],
				[1330, 8],
				[1331, 9],
			],
			objectives: [[1350, "baron", 100]],
		}),
	]);
	expect(fights.first[1]).toEqual([
		[0, 0],
		[0, 1],
		[1, 1],
	]);
});

test("a later fight won by the rival, a lone kill or more, takes the baron from the one before it", () => {
	const takes = (later: GameDigest["deaths"]) =>
		baronTakes([
			digest({
				deaths: [[1300, 6], [1301, 7], ...later],
				objectives: [[1340, "baron", 100]],
			}),
		]).fights.first[1];
	expect(takes([])).toEqual([
		[0, 0],
		[1, 1],
		[0, 0],
	]);
	expect(takes([[1320, 1]])).toEqual([
		[0, 0],
		[0, 1],
		[0, 0],
	]);
	// Three for two: red chooses too, with one more player up.
	expect(
		takes([
			[1320, 1],
			[1321, 2],
			[1322, 3],
		]),
	).toEqual([
		[0, 1],
		[0, 1],
		[0, 0],
	]);
});

test("the second barons that go to the team of the first, of the games that have a second (#2069)", () => {
	const barons = (...teams: (100 | 200)[]) =>
		digest({
			objectives: teams.map((team, i) => [1300 + 400 * i, "baron", team]),
		});
	expect(
		sameTeamBarons([
			barons(),
			barons(100),
			barons(100, 100),
			barons(200, 200, 100),
			barons(200, 100, 200),
		]),
	).toEqual([2, 3]);
});
