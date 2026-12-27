import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
	initialRanking,
	preseasonRanking,
	type RankingSeries,
	rankingPlaces,
	rankSeries,
} from "../career/ranking";

const league: RankingSeries = {
	competition: "lck",
	stage: "regular",
	play: "roundRobin",
	day: 12,
	teams: ["a", "b"],
	score: [2, 1],
	winner: "a",
	tiebreaker: false,
};
const worlds: RankingSeries = {
	...league,
	competition: "worlds",
	stage: "knockout",
	play: "singleElim",
	score: [3, 0],
};
const ratings = (a = 1500, b = 1500) =>
	new Map([
		["a", a],
		["b", b],
	]);
const result = (series: Partial<RankingSeries> = {}, difference = 0) => {
	const { changes } = rankSeries(ratings(1500 + difference), [
		{ ...league, ...series },
	]);
	const [winner, loser] = changes;
	if (!winner || !loser) throw new Error("Missing series breakdown");
	return { winner, loser };
};
const gain = (series: Partial<RankingSeries> = {}, difference = 0) =>
	result(series, difference).winner.change;

describe("world ranking per official series (plan 51)", () => {
	const points = fc.integer({ min: -1_000_000, max: 1_000_000 });
	const score = fc.constantFrom<RankingSeries["score"]>(
		[1, 0],
		[2, 0],
		[2, 1],
		[3, 0],
		[3, 1],
		[3, 2],
	);
	const series = fc
		.record({
			event: fc.constantFrom(league, worlds),
			score,
			reverse: fc.boolean(),
		})
		.map(
			({ event, score, reverse }): RankingSeries =>
				reverse
					? { ...event, score: [score[1], score[0]], winner: "b" }
					: { ...event, score },
		);

	it("G1 transfers exactly the same whole points, even at the cap", async () => {
		await fc.assert(
			fc.property(points, points, series, (a, b, played) => {
				const before = ratings(a, b);
				const { points: after, changes } = rankSeries(before, [played]);
				expect(before).toEqual(ratings(a, b));
				expect(changes).toHaveLength(2);
				for (const row of changes) {
					expect(Number.isSafeInteger(row.change)).toBe(true);
					expect(row.before).toBe(before.get(row.team));
					expect(after.get(row.team)).toBe(row.before + row.change);
				}
				expect([...after.values()].reduce((x, y) => x + y)).toBe(a + b);
			}),
		);
		expect(gain({}, 100_000)).toBe(0);
		expect(gain(worlds, 100_000)).toBe(1);
	});

	it("G2 never charges winners or rewards losers, including equal ratings", async () => {
		await fc.assert(
			fc.property(
				points,
				fc.oneof(points, fc.constant(0)),
				series,
				(a, gap, played) => {
					const { changes } = rankSeries(ratings(a, a + gap), [played]);
					for (const row of changes) {
						if (row.team === played.winner)
							expect(row.change).toBeGreaterThanOrEqual(0);
						else expect(row.change).toBeLessThanOrEqual(0);
					}
				},
			),
		);
	});

	it("G3 rewards upsets more and caps the difference at either end", () => {
		expect(gain({}, -400)).toBeGreaterThan(gain({}, 400));
		for (const d of [-800, 800]) {
			expect(result({}, 10 * d)).toMatchObject({
				winner: {
					expected: result({}, d).winner.expected,
					change: gain({}, d),
				},
			});
		}
	});

	it("G4 uses the stage even in tiebreakers and distinguishes the Worlds play-in bracket", () => {
		const stages: [string, string, RankingSeries["play"], number][] = [
			["lck", "regular", "roundRobin", 16],
			["lcp", "split", "swiss", 16],
			["lpl", "groups", "groups", 16],
			["lck", "playoffs", "doubleElim", 24],
			["lec", "playoffs", "singleElim", 24],
			["first-stand", "groupA", "doubleElim", 32],
			["msi", "bracket", "doubleElim", 32],
			["worlds", "playin", "doubleElim", 32],
			["worlds", "swiss", "swiss", 32],
			["worlds", "knockout", "singleElim", 40],
		];
		for (const [competition, stage, play, k] of stages) {
			const regular = result({ competition, stage, play, score: [1, 0] });
			expect(regular.winner).toMatchObject({ k, change: k / 2 });
			expect(
				result({ competition, stage, play, score: [1, 0], tiebreaker: true }),
			).toEqual(regular);
		}
	});

	it("G4 applies Bo and sweep multipliers once, in fixed point", () => {
		const formats: [RankingSeries["score"], number, number][] = [
			[[1, 0], 10_000, 20],
			[[2, 1], 12_500, 25],
			[[2, 0], 15_000, 30],
			[[3, 2], 15_000, 30],
			[[3, 1], 15_000, 30],
			[[3, 0], 18_000, 36],
		];
		for (const [score, m, change] of formats) {
			const { winner, loser } = result({ ...worlds, score });
			expect(winner).toMatchObject({
				team: "a",
				opponent: "b",
				expected: 5000,
				k: 40,
				m,
				change,
			});
			expect(loser).toMatchObject({
				team: "b",
				opponent: "a",
				expected: 5000,
				k: 40,
				m,
				change: -change,
			});
		}
		expect(gain({}, 127)).toBe(6); // 6.5 rounds down
		expect(gain({ ...worlds, score: [3, 2] }, 127)).toBe(20); // 19.5 rounds up
	});

	it("G5 stays within one unit of the Elo curve for every integer difference", () => {
		let previous = 0;
		for (let d = -800; d <= 800; d++) {
			const { winner, loser } = result({}, d);
			const exact = 10_000 / (1 + 10 ** (-d / 400));
			expect(Number.isInteger(winner.expected)).toBe(true);
			expect(Math.abs(winner.expected - exact)).toBeLessThanOrEqual(1);
			expect(winner.expected).toBeGreaterThanOrEqual(previous);
			expect(loser.expected).toBe(10_000 - winner.expected);
			previous = winner.expected;
		}
		expect(result().winner.expected).toBe(5000);
	});

	it("G6 replays same-day facts in the given order, including a winner listed second", () => {
		const upset: RankingSeries = { ...league, score: [1, 2], winner: "b" };
		const run = () => rankSeries(ratings(), [worlds, upset]);
		expect(run()).toEqual(run());
		expect(run().points).toEqual(ratings(1524, 1476));
		expect(run().changes[2]).toMatchObject({
			team: "b",
			before: 1464,
			change: 12,
		});
		expect(rankSeries(ratings(), [upset, worlds]).points).toEqual(
			ratings(1528, 1472),
		);
	});
});

const teams = ["a", "b", "c", "d", "e"].map((id, i) => {
	const competition = i < 2 ? "lck" : i < 4 ? "lec" : "lpl";
	return { id, competition, region: competition, rank: i + 1 };
});
const equal = new Map(teams.map(({ id }) => [id, 1500]));

describe("world ranking across teams", () => {
	it("G7 shrinks each league by a quarter with one rounding, preserving singleton leagues", () => {
		const points = new Map([
			["a", 1600],
			["b", 1400],
			["c", 1004],
			["d", 1000],
			["e", 1755],
		]);
		const rows = preseasonRanking(teams, points);
		expect(rows.map((row) => row.points)).toEqual([
			1575, 1425, 1004, 1000, 1755,
		]);
		points.set("c", 1005);
		const next = preseasonRanking(teams, points);
		expect(next.map((row) => row.points)).toEqual([
			1575, 1425, 1004, 1001, 1755,
		]);
		for (const league of ["lck", "lec", "lpl"]) {
			const members = next.filter((row) => row.competition === league);
			const sum = members.reduce(
				(total, row) => total + row.points - row.before,
				0,
			);
			expect(Math.abs(sum)).toBeLessThanOrEqual(members.length);
		}
	});

	it("G7 rejects an unsafe product even when the league total offsets it", () => {
		const members = teams.slice(0, 3).map((team) => ({
			...team,
			competition: "lck",
		}));
		const points = new Map([
			["a", 1_010_000_000_000_001],
			["b", -600_000_000_000_000],
			["c", -600_000_000_000_000],
		]);
		expect(() => preseasonRanking(members, points)).toThrow(RangeError);
	});

	it("G8 breaks ties by previous place, then global seed, then id", () => {
		const tied = teams
			.map((team) => (team.id === "a" ? { ...team, rank: 3 } : team))
			.reverse();
		const places = rankingPlaces(tied, equal);
		expect(places.map((row) => row.team)).toEqual(["b", "a", "c", "d", "e"]);
		expect(places.map((row) => row.place)).toEqual([1, 2, 3, 4, 5]);
		const previous = new Map([
			["d", 1],
			["a", 2],
			["e", 3],
			["c", 4],
			["b", 5],
		]);
		const points = new Map(equal).set("b", 1501);
		expect(
			rankingPlaces(tied, points, previous).map((row) => row.team),
		).toEqual(["b", "d", "a", "e", "c"]);
	});

	it("G9 moves regional means only through cross-region series", () => {
		const means = (points: ReadonlyMap<string, number>) =>
			["lck", "lec"].map(
				(region) =>
					teams
						.filter((team) => team.region === region)
						.reduce((sum, { id }) => sum + (points.get(id) ?? 0), 0) / 2,
			);
		const domestic = rankSeries(equal, [
			league,
			{
				...league,
				competition: "lec",
				teams: ["c", "d"],
				winner: "d",
				score: [0, 2],
			},
		]);
		expect(means(domestic.points)).toEqual([1500, 1500]);
		const local = rankSeries(domestic.points, [worlds]);
		expect(means(local.points)).toEqual([1500, 1500]);
		const cross = rankSeries(local.points, [
			{ ...worlds, teams: ["a", "c"] },
			{ ...worlds, teams: ["b", "d"], winner: "b" },
		]);
		const [up, down] = means(cross.points);
		expect(up).toBeGreaterThan(1500);
		expect(down).toBeLessThan(1500);
	});

	it("G10 adds signed content ratings to 1500", () => {
		const points = initialRanking([
			{ id: "a", competition: "lck", region: "lck", rank: 1, rating: -75 },
			{ id: "b", competition: "lec", region: "lec", rank: 2, rating: 120 },
		]);
		expect(points).toEqual(ratings(1425, 1620));
	});

	it("G10 starts legacy teams in global seed order regardless of input order or league", () => {
		const points = initialRanking([...teams].reverse());
		expect(teams.map(({ id }) => points.get(id))).toEqual([
			1520, 1510, 1500, 1490, 1480,
		]);
		expect(initialRanking(teams)).toEqual(points);
		expect(
			initialRanking(
				teams.map((team) => (team.id === "b" ? { ...team, rating: 0 } : team)),
			).get("b"),
		).toBe(1500);
	});
});
