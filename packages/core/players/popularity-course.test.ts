import type { PastHonours, PastResult } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { SCALE } from "../math/fixed";
import { todayPopularity } from "./popularity";
import { type KnownPlayer, popularityCourse } from "./popularity-course";

// Plan 30, fans and prestige, U1 (#2019): how a player's popularity got to
// today's and how far the next word is.

const NOW = 2027;
const title = (event: PastResult["event"], year: number): PastResult => ({
	year,
	event,
	tournament: event === "league" ? "LCK" : event,
	competition: `${event} ${year}`,
	team: "T1",
	club: "T1",
});
const player = (
	won: Partial<Omit<PastHonours, "awards">> = {},
	levels: Partial<KnownPlayer> = {},
): KnownPlayer => ({
	won: { titles: [], lostFinals: [], awards: [], starterYears: [], ...won },
	season: NOW,
	firstSeason: 2026,
	level: 0,
	pastLevels: [0],
	...levels,
});
const points = (of: KnownPlayer) =>
	popularityCourse(of).years.map(({ points }) => points / SCALE);

describe("the years of a popularity", () => {
	it("tells what it was as each year started, from the first with anything", () => {
		const { years, direction, forgotten, next, below } = popularityCourse(
			player({ titles: [title("worlds", 2024)] }),
		);
		expect(years).toEqual([
			{ year: 2024, points: 0, height: 0, cup: "worlds", estimated: true },
			{
				year: 2025,
				points: 12 * SCALE,
				// A third of the way from «popular», 9, to «star», 18.
				height: 23_333,
				cup: null,
				estimated: true,
			},
			{
				year: 2026,
				points: 10 * SCALE,
				height: 21_111,
				cup: null,
				estimated: false,
			},
			{
				year: 2027,
				points: 8 * SCALE,
				height: 18_000,
				cup: null,
				estimated: false,
			},
		]);
		expect(direction).toBe("down");
		expect(forgotten).toBe(2 * SCALE);
		expect(next).toEqual({ level: "popular", missing: SCALE });
		expect(below).toEqual({ level: "unknown", margin: 4 * SCALE });
	});

	it("of a rookie is flat, with the first word ahead", () => {
		const { years, direction, forgotten, next, below } = popularityCourse(
			player(),
		);
		expect(years.map(({ year, points }) => [year, points])).toEqual([
			[2026, 0],
			[2027, 0],
		]);
		expect(direction).toBe("steady");
		expect(forgotten).toBe(0);
		expect(next).toEqual({ level: "known", missing: 4 * SCALE });
		expect(below).toBeNull();
	});

	it("shows the best international of each year, and no league", () => {
		const { years } = popularityCourse(
			player({
				titles: [
					title("league", 2025),
					title("msi", 2026),
					title("worlds", 2026),
				],
			}),
		);
		expect(years.map(({ cup }) => cup)).toEqual([null, "worlds", null]);
	});

	it("has nothing over the highest word, and ends its floor at 90 points", () => {
		const won = (times: number) =>
			popularityCourse(
				player({
					titles: Array.from({ length: times }, () => title("worlds", 2026)),
				}),
			);
		const star = won(2);
		expect(star.next).toBeNull();
		expect(star.below).toEqual({ level: "popular", margin: 6 * SCALE });
		expect(star.direction).toBe("up");
		expect(won(20).years.at(-1)?.height).toBe(4 * SCALE);
	});

	it("counts the years before the career with the level it opened with", () => {
		const starterYears = [2023, 2024, 2025, 2026];
		const levels = { level: 95, pastLevels: [85] };
		const withLevel = points(player({ starterYears }, levels));
		const without = points(player({ starterYears }));
		// Half a point each over 75, once he has a year as a starter.
		expect(withLevel.map((n, i) => n - (without[i] ?? 0))).toEqual([
			0, 5, 5, 5, 10,
		]);
	});

	it("counts each closed season with the level it was played with", () => {
		const starterYears = [2024, 2025, 2026];
		const past = { firstSeason: 2025, pastLevels: [95, 79], level: 85 };
		const levels = points(player({ starterYears }, past));
		const without = points(
			player({ starterYears }, { ...past, pastLevels: [0, 0], level: 0 }),
		);
		expect(levels.map((n, i) => n - (without[i] ?? 0))).toEqual([0, 10, 2, 5]);
	});

	const events = fc.constantFrom("worlds", "msi", "firstStand", "league");
	const players = fc
		.record({
			titles: fc.array(
				fc.record({ event: events, year: fc.integer({ min: 2011, max: NOW }) }),
				{ maxLength: 12 },
			),
			starterYears: fc.uniqueArray(fc.integer({ min: 2011, max: NOW })),
			level: fc.integer({ min: 0, max: 100 }),
			pastLevels: fc.array(fc.integer({ min: 0, max: 100 }), {
				minLength: 1,
				maxLength: 1,
			}),
		})
		.map(({ titles, starterYears, ...levels }) =>
			player(
				{
					titles: titles.map(({ event, year }) =>
						title(event as PastResult["event"], year),
					),
					starterYears,
				},
				levels,
			),
		);

	it("ends in today's, between its two words", async () => {
		await fc.assert(
			fc.property(players, (of) => {
				const today = todayPopularity(of.won, of);
				const { years, next, below, forgotten } = popularityCourse(of);
				expect(years.length).toBeGreaterThan(1);
				expect(years.at(-1)).toMatchObject({
					year: NOW,
					points: today.points,
					estimated: false,
				});
				expect(forgotten).toBeGreaterThanOrEqual(0);
				expect(next?.missing ?? 1).toBeGreaterThan(0);
				expect(below?.margin ?? 0).toBeGreaterThanOrEqual(0);
				const words = ["unknown", "known", "popular", "star"];
				const floor = words.indexOf(today.level);
				expect(next?.level).toBe(words[floor + 1]);
				expect(below?.level).toBe(words[floor - 1]);
				const { height = 0 } = years.at(-1) ?? {};
				expect(height).toBeGreaterThanOrEqual(floor * SCALE);
				expect(height).toBeLessThanOrEqual((floor + 1) * SCALE);
			}),
		);
	});
});
