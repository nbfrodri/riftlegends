import { expect, test } from "vitest";
import { emptyDigest } from "./digest.fixtures.ts";
import { paceAggregate } from "./timeline-pace.ts";
import type { GameDigest, Team } from "./timelines.ts";

const game = emptyDigest;
const tower = (
	second: number,
	team: Team,
): GameDigest["objectives"][number] => [second, "tower", team];
const inhibitor = (
	second: number,
	team: Team,
): GameDigest["objectives"][number] => [second, "inhibitor", team];

test("team gold is spread per 5-minute mark for both teams, the winner and the loser", () => {
	// Blue wins every game: blue holds 10.000 + i and red 9.000 + i at 5 min.
	const games = Array.from({ length: 30 }, (_, index) =>
		game({
			gold5: [[10_000 + index, 9_000 + index]],
			goldEnd: [50_000 + index, 40_000 + index],
		}),
	);
	const { gold } = paceAggregate(games);
	expect(gold.minutes).toHaveLength(1);
	const [five] = gold.minutes;
	expect(five).toEqual({
		minute: 5,
		games: 30,
		team: { p10: 9_005, p50: 9_029, p90: 10_023 },
		winner: { p10: 10_002, p50: 10_014, p90: 10_026 },
		loser: { p10: 9_002, p50: 9_014, p90: 9_026 },
	});
	expect(gold.end.games).toBe(30);
	expect(gold.end.winner.p50).toBe(50_014);
	expect(gold.end.loser.p50).toBe(40_014);
});

test("the winner is the red team when red wins", () => {
	const games = Array.from({ length: 30 }, () =>
		game({ winner: 200, gold5: [[8_000, 9_000]], goldEnd: [30_000, 40_000] }),
	);
	const { gold } = paceAggregate(games);
	expect(gold.minutes[0]?.winner.p50).toBe(9_000);
	expect(gold.minutes[0]?.loser.p50).toBe(8_000);
	expect(gold.end.winner.p50).toBe(40_000);
});

test("a mark stops being published where fewer than 30 games reach it", () => {
	const long = Array.from({ length: 30 }, () =>
		game({ gold5: [[1, 1]], goldEnd: [1, 1] }),
	);
	const longer = Array.from({ length: 29 }, () =>
		game({
			gold5: [
				[1, 1],
				[2, 2],
			],
			goldEnd: [1, 1],
		}),
	);
	expect(
		paceAggregate([...long, ...longer]).gold.minutes.map((m) => m.minute),
	).toEqual([5]);
	const { gold } = paceAggregate([...long, ...longer, ...longer.slice(0, 1)]);
	expect(gold.minutes.map((m) => m.minute)).toEqual([5, 10]);
});

test("towers and inhibitors are counted per game in 5-minute spans, the last open", () => {
	const games = [
		game({
			end: 2400,
			objectives: [
				tower(10 * 60 + 5, 100),
				tower(16 * 60, 100),
				tower(21 * 60, 200),
				inhibitor(36 * 60, 100),
			],
		}),
		game({ end: 2400, objectives: [tower(16 * 60, 100)] }),
	];
	const { spans } = paceAggregate(games);
	expect(spans.map((span) => span.from)).toEqual([
		0, 5, 10, 15, 20, 25, 30, 35,
	]);
	// 10-15: one tower in two games = 0,50 per game.
	expect(spans[2]).toEqual({ from: 10, towers100: 50, inhibitors100: 0 });
	expect(spans[3]).toEqual({ from: 15, towers100: 100, inhibitors100: 0 });
	expect(spans[4]).toEqual({ from: 20, towers100: 50, inhibitors100: 0 });
	expect(spans[7]).toEqual({ from: 35, towers100: 0, inhibitors100: 50 });
});

test("towers per game, taken by the winner and by the loser", () => {
	const games = [
		game({ objectives: [tower(900, 100), tower(1000, 100), tower(1100, 200)] }),
		game({ objectives: [tower(900, 100)] }),
		game({ winner: 200, objectives: [tower(900, 200), tower(1000, 200)] }),
	];
	const { towers } = paceAggregate(games);
	expect(towers.games).toBe(3);
	expect(towers.perGame).toEqual({ games: 3, p10: 1, p50: 2, p90: 3 });
	// Winner 2 + 1 + 2 = 5 towers and loser 1 + 0 + 0 = 1 over three games.
	expect(towers.winner100).toBe(167);
	expect(towers.loser100).toBe(33);
});

test("first tower, first inhibitor and the winner's first inhibitor to the end", () => {
	const games = [
		game({
			end: 2000,
			objectives: [tower(900, 100), inhibitor(1500, 100), inhibitor(1600, 200)],
		}),
		game({
			end: 2100,
			objectives: [tower(1000, 200), inhibitor(1700, 200)],
		}),
		// The winner never took an inhibitor: not in the last figure.
		game({ end: 1800, objectives: [tower(1100, 100)] }),
	];
	const pace = paceAggregate(games);
	expect(pace.firstTower).toEqual({ games: 3, p10: 900, p50: 1000, p90: 1100 });
	expect(pace.firstInhibitor).toEqual({
		games: 2,
		p10: 1500,
		p50: 1500,
		p90: 1700,
	});
	expect(pace.winnerInhibitorToEnd).toEqual({
		games: 1,
		p10: 500,
		p50: 500,
		p90: 500,
	});
});

test("comebacks: games 3,000 or more apart at 20:00 and how many the team behind wins", () => {
	const at20 = (blue: number, red: number, winner: Team) =>
		game({
			winner,
			gold5: [
				[1, 1],
				[2, 2],
				[3, 3],
				[blue, red],
			],
		});
	const { comebacks } = paceAggregate([
		at20(33_000, 30_000, 200),
		at20(30_000, 33_000, 200),
		at20(30_000, 36_000, 200),
		at20(36_000, 30_000, 100),
		// 2,999 apart, and a game over before 20:00: they do not count.
		at20(32_999, 30_000, 200),
		game({ winner: 200, gold5: [[9_000, 1_000]] }),
	]);
	expect(comebacks).toEqual({ games: 4, won: 1, wonBp: 2_500 });
});

test("an empty input has no marks and zero figures", () => {
	const pace = paceAggregate([]);
	expect(pace.gold.minutes).toEqual([]);
	expect(pace.gold.end.games).toBe(0);
	expect(pace.towers.winner100).toBe(0);
	expect(pace.firstTower).toEqual({ games: 0, p10: 0, p50: 0, p90: 0 });
	expect(pace.comebacks).toEqual({ games: 0, won: 0, wonBp: 0 });
});
