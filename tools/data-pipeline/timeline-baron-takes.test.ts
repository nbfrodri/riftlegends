import { describe, expect, test } from "vitest";
import {
	respawnTime,
	coreRules as rules,
} from "../../packages/core/pipeline.ts";
import { emptyDigest } from "./digest.fixtures.ts";
import {
	baronTakes,
	pickChoices,
	sameTeamBarons,
} from "./timeline-baron-takes.ts";
import type { GameDigest } from "./timelines.ts";

/** Everyone at level 18 from the first minute: a death at 20:00 lasts 55 s. */
const late = Array.from({ length: 10 }, () =>
	Array.from({ length: 17 }, () => 60),
);
const digest = (own: Partial<GameDigest>) =>
	emptyDigest({ end: 2400, levels: late, ...own });
const idle = { taken: 0, upSeconds: 0, perMinuteBp: 0 };

/** The takes a minute of one game, the first baron's by span. */
const first = (own: Partial<GameDigest>) =>
	baronTakes([digest(own)]).quiet.first;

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
		first({ objectives: [[second, "baron", 100]] }).map(({ taken }) => taken);
	expect(at(21 * 60 - 1)).toEqual([1, 0, 0, 0, 0]);
	expect(at(21 * 60)).toEqual([0, 1, 0, 0, 0]);
	expect(at(24 * 60)).toEqual([0, 0, 1, 0, 0]);
	expect(at(25 * 60)).toEqual([0, 0, 0, 1, 0]);
	expect(at(30 * 60)).toEqual([0, 0, 0, 0, 1]);
});

test("the 60 s after a team fight are its winner's, level again or not, if it left him with more players up", () => {
	const quiet = (own: Partial<GameDigest>) => first({ end: 1259, ...own })[0];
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
	// won by the rival before the baron was up: a choice of nobody's.
	expect(
		quiet({
			deaths: [[1190, 1], [1190, 2], [1190, 3], ...fight],
		})?.upSeconds,
	).toBe(59);
});

test("the 60 s after a lone kill are its side's too, level again or not, if it left it with more players up (#2073)", () => {
	const quiet = (own: Partial<GameDigest>) =>
		first({ end: 1259, deaths: [[1220, 6]], ...own })[0];
	// Up from 1201 to 1220.
	expect(quiet({})?.upSeconds).toBe(20);
	expect(quiet({ objectives: [[1250, "baron", 200]] })?.taken).toBe(0);
	// At level 1 he is back in a few seconds, and they are still its own.
	const levels = Array.from({ length: 10 }, () => []);
	expect(quiet({ levels })?.upSeconds).toBe(20);
	// With one of his own already down the kill leaves nobody ahead.
	const down: GameDigest["deaths"] = [
		[1190, 1],
		[1220, 6],
	];
	expect(quiet({ deaths: down })?.upSeconds).toBe(59);
	// Nor does it end the minute of the rival, if he chose with the baron up.
	const chose: GameDigest["deaths"] = [
		[1201, 1],
		[1220, 6],
	];
	expect(quiet({ deaths: chose })?.upSeconds).toBe(1);
});

describe("the choice of the baron after a lone kill (#2073)", () => {
	const kill: GameDigest["deaths"] = [[1500, 6]];
	const chosen = (own: Partial<GameDigest> = {}) =>
		pickChoices(digest({ deaths: kill, ...own }));
	const baron = (at: number, team: 100 | 200 = 100) => ({
		objectives: [[at, "baron", team]] as GameDigest["objectives"],
	});

	test("one for each kill with the baron up that leaves its side with more players up, by its second", () => {
		expect(chosen()).toEqual([
			{ order: "first", span: 3, winner: 100, last: 1500, after: undefined },
		]);
		// Before the baron, and with nobody more up.
		expect(chosen({ deaths: [[1199, 6]] })).toEqual([]);
		expect(chosen({ deaths: [[1470, 1], ...kill] })).toMatchObject([
			{ winner: 200, last: 1470 },
		]);
		const later = chosen({ deaths: [[1900, 1]], ...baron(1500) });
		expect(later).toMatchObject([{ order: "later", span: 1, winner: 200 }]);
	});

	test("is taken if its side has it within 60 s, level again by then or not", () => {
		const secondsTo = (own: Partial<GameDigest>) => chosen(own)[0]?.after;
		expect(secondsTo(baron(1560))).toBe(60);
		expect(secondsTo(baron(1561))).toBeUndefined();
		expect(secondsTo(baron(1530, 200))).toBeUndefined();
		const levels = Array.from({ length: 10 }, () => []);
		expect(secondsTo({ ...baron(1550), levels })).toBe(50);
	});

	test("the rival killing one back leaves it his; winning again himself, it is of the last one", () => {
		const takes = (at: number, player: number) =>
			chosen({ ...baron(1550), deaths: [...kill, [at, player]] }).map(
				({ last, after }) => [last, after],
			);
		// Level then: red has nothing to choose.
		expect(takes(1520, 1)).toEqual([[1500, 50]]);
		expect(takes(1520, 7)).toEqual([
			[1500, undefined],
			[1520, 30],
		]);
	});

	test("two deaths are a fight, and a kill in the minute after one is not a choice: its winner has chosen", () => {
		const fight: GameDigest["deaths"] = [
			[1500, 6],
			[1510, 7],
		];
		expect(chosen({ deaths: fight })).toEqual([]);
		expect(chosen({ deaths: [...fight, [1570, 8]] })).toEqual([]);
		expect(chosen({ deaths: [...fight, [1571, 8]] })).toHaveLength(1);
	});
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

test("a later team fight won by the rival takes the baron from the one before it, and a lone kill is part of its minute (#2073)", () => {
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
	for (const player of [1, 8])
		expect(takes([[1320, player]])).toEqual([
			[0, 0],
			[1, 1],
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

test("every baron counts once: after a team fight, after a lone kill or away from them (#2073)", () => {
	const counts = (...deaths: GameDigest["deaths"]) => {
		const game = digest({ deaths, objectives: [[1550, "baron", 100]] });
		const { quiet, fights } = baronTakes([game]);
		return {
			fight: fights.first.flat().reduce((sum, [taken]) => sum + taken, 0),
			pick: pickChoices(game).filter(({ after }) => after).length,
			quiet: quiet.first.reduce((sum, { taken }) => sum + taken, 0),
		};
	};
	const [fight, pick, quiet] = ["fight", "pick", "quiet"].map((own) => ({
		...{ fight: 0, pick: 0, quiet: 0 },
		[own]: 1,
	}));
	expect(counts()).toEqual(quiet);
	expect(counts([1489, 6])).toEqual(quiet);
	expect(counts([1500, 6])).toEqual(pick);
	// The rival kills one back, and it is still of the first kill.
	expect(counts([1517, 6], [1548, 1])).toEqual(pick);
	expect(counts([1500, 6], [1530, 7])).toEqual(pick);
	// Nobody won the fight before the kill: it does not choose for it.
	expect(counts([1470, 1], [1471, 6], [1520, 7])).toEqual(pick);
	expect(counts([1500, 6], [1501, 7])).toEqual(fight);
	expect(counts([1500, 6], [1501, 7], [1530, 8])).toEqual(fight);
	expect(counts([1500, 6], [1530, 7], [1531, 8])).toEqual(fight);
});
