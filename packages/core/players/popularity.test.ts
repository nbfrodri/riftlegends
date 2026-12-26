import { AWARD_KINDS, HONOUR_EVENTS } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it, test } from "vitest";
import { fromInt, SCALE } from "../math/fixed";
import {
	type HonourEvent,
	honourPoints,
	hostsStream,
	type PlayerRecord,
	popularity,
	popularityLevel,
	recordOf,
	todayPopularity,
	type WonByYear,
} from "./popularity";

const nothing: PlayerRecord = {
	titles: [],
	lostFinals: [],
	awards: { leagueMvp: 0, finalsMvp: 0, allPro1: 0, allPro2: 0, allPro3: 0 },
	starterYears: 0,
	peakLevel: 0,
};
const title = (event: HonourEvent) =>
	honourPoints({ titles: [{ event }], lostFinals: [] });
const lostFinal = (event: HonourEvent) =>
	honourPoints({ titles: [], lostFinals: [{ event }] });

const count = fc.integer({ min: 0, max: 20 });
const honours = fc.array(
	fc.record({ event: fc.constantFrom(...HONOUR_EVENTS) }),
	{ maxLength: 12 },
);
const records: fc.Arbitrary<PlayerRecord> = fc.record({
	titles: honours,
	lostFinals: honours,
	awards: fc.record({
		leagueMvp: count,
		finalsMvp: count,
		allPro1: count,
		allPro2: count,
		allPro3: count,
	}),
	starterYears: count,
	peakLevel: fc.integer({ min: 0, max: 100 }),
});

describe("F1: more of a career never lowers the honours nor the popularity", () => {
	it("starts unknown, with nothing", () => {
		expect(popularity(nothing)).toEqual({
			points: 0,
			level: "unknown",
			parts: { honours: 0, awards: 0, starterYears: 0, peakLevel: 0 },
		});
	});

	it("a title and a lost final always add", async () => {
		await fc.assert(
			fc.property(
				records,
				fc.constantFrom(...HONOUR_EVENTS),
				(record, event) => {
					const { titles, lostFinals } = record;
					for (const more of [
						{ ...record, titles: [...titles, { event }] },
						{ ...record, lostFinals: [...lostFinals, { event }] },
					]) {
						expect(honourPoints(more)).toBeGreaterThan(honourPoints(record));
						expect(popularity(more).points).toBeGreaterThan(
							popularity(record).points,
						);
					}
				},
			),
		);
	});

	it("an award and a year as a starter always add", async () => {
		await fc.assert(
			fc.property(records, fc.constantFrom(...AWARD_KINDS), (record, kind) => {
				const { points } = popularity(record);
				const awards = { ...record.awards, [kind]: record.awards[kind] + 1 };
				const starterYears = record.starterYears + 1;
				expect(popularity({ ...record, awards }).points).toBeGreaterThan(
					points,
				);
				expect(popularity({ ...record, starterYears }).points).toBeGreaterThan(
					points,
				);
			}),
		);
	});

	it("a higher peak level never lowers it, and only counts above 75", async () => {
		await fc.assert(
			fc.property(records, fc.integer({ min: 0, max: 100 }), (record, peak) => {
				const [low, high] = [record.peakLevel, peak].sort((a, b) => a - b);
				expect(
					popularity({ ...record, peakLevel: high ?? 0 }).points,
				).toBeGreaterThanOrEqual(
					popularity({ ...record, peakLevel: low ?? 0 }).points,
				);
			}),
		);
		const peakPoints = (peakLevel: number) =>
			popularity({ ...nothing, peakLevel }).parts.peakLevel;
		expect([75, 76, 90].map(peakPoints)).toEqual([0, 5_000, 75_000]);
	});

	it("the breakdown adds up to the points", async () => {
		await fc.assert(
			fc.property(records, (record) => {
				const { points, parts } = popularity(record);
				expect(Object.values(parts).reduce((a, b) => a + b, 0)).toBe(points);
			}),
		);
	});
});

describe("F2: titles in order", () => {
	it("Worlds over MSI and First Stand, and these over a league", () => {
		expect(title("worlds")).toBeGreaterThan(title("msi"));
		expect(title("msi")).toBe(title("firstStand"));
		expect(title("firstStand")).toBeGreaterThan(title("league"));
	});

	test.each(HONOUR_EVENTS)("a lost final of %s is half its title", (event) => {
		expect(2 * lostFinal(event)).toBe(title(event));
	});

	it("the runner-up of Worlds is over a league champion", () => {
		expect(lostFinal("worlds")).toBeGreaterThan(title("league"));
	});

	it("gives the points of the plan", () => {
		const { points, parts } = popularity({
			titles: [{ event: "worlds" }, { event: "league" }],
			lostFinals: [{ event: "league" }],
			awards: {
				leagueMvp: 1,
				finalsMvp: 1,
				allPro1: 1,
				allPro2: 1,
				allPro3: 1,
			},
			starterYears: 4,
			peakLevel: 86,
		});
		expect(parts).toEqual({
			honours: 14.5 * SCALE,
			awards: 8 * SCALE,
			starterYears: 4 * SCALE,
			peakLevel: 5.5 * SCALE,
		});
		expect(points).toBe(32 * SCALE);
	});
});

describe("F5: the level in words and the stream share one scale", () => {
	test.each([
		[0, "unknown"],
		[3, "unknown"],
		[4, "known"],
		[11, "known"],
		[12, "popular"],
		[24, "popular"],
		[25, "star"],
		[49, "star"],
		[50, "legend"],
		[500, "legend"],
	] as const)("%i points: %s", (points, level) => {
		expect(popularityLevel(fromInt(points))).toBe(level);
	});

	it("streams from «popular» up, never below", async () => {
		await fc.assert(
			fc.property(records, (record) => {
				const { points, level } = popularity(record);
				expect(hostsStream(points)).toBe(
					level !== "unknown" && level !== "known",
				);
			}),
		);
		const starterFor = (starterYears: number) =>
			popularity({ ...nothing, starterYears, peakLevel: 76 }).points;
		expect(hostsStream(starterFor(11))).toBe(false);
		expect(hostsStream(starterFor(12))).toBe(true);
	});
});

const empty: WonByYear = {
	titles: [],
	lostFinals: [],
	awards: [],
	starterYears: [],
};
/** The season in play, after any of `past`. */
const NOW = 2030;
const year = fc.integer({ min: NOW - 9, max: NOW });
const datedHonours = fc.array(
	fc.record({ event: fc.constantFrom(...HONOUR_EVENTS), year }),
	{ maxLength: 8 },
);
const past: fc.Arbitrary<WonByYear> = fc.record({
	titles: datedHonours,
	lostFinals: datedHonours,
	awards: fc.array(
		fc.record({ award: fc.constantFrom(...AWARD_KINDS), year }),
		{ maxLength: 8 },
	),
	starterYears: fc.uniqueArray(year),
});
const levels = fc.integer({ min: 0, max: 100 });

const today = (won: WonByYear, season = NOW, level = 0) =>
	todayPopularity(won, { season, level });
const wonWorlds = (year: number): WonByYear => ({
	...empty,
	titles: [{ event: "worlds", year }],
});

describe("today's popularity, apart from the legacy (plan 30, #2016)", () => {
	it("J1: the legacy counts the same however long ago it was won", async () => {
		await fc.assert(
			fc.property(past, levels, fc.nat(20), (won, peakLevel, years) => {
				const older = <T extends { year: number }>(rows: readonly T[]) =>
					rows.map((row) => ({ ...row, year: row.year - years }));
				const before: WonByYear = {
					titles: older(won.titles),
					lostFinals: older(won.lostFinals),
					awards: older(won.awards),
					starterYears: won.starterYears.map((year) => year - years),
				};
				expect(popularity(recordOf(before, peakLevel))).toEqual(
					popularity(recordOf(won, peakLevel)),
				);
			}),
		);
	});

	it("J2: each preseason forgets a fifth, down to a fifth of what he won", () => {
		// Worlds is 10 points, and 2 of them stay for good.
		const points = [0, 1, 2, 3, 4, 5, 6, 10].map(
			(years) => today(wonWorlds(NOW), NOW + 1 + years).points / SCALE,
		);
		expect(points).toEqual([12, 10, 8, 6, 4, 2, 2, 2]);
	});

	it("J2: whoever does not play is never better known a year later", async () => {
		await fc.assert(
			fc.property(past, levels, fc.nat(8), (won, level, years) => {
				const season = NOW + 1 + years;
				const later = today(won, season + 1, level);
				expect(later.points).toBeLessThanOrEqual(
					today(won, season, level).points,
				);
				expect(later.points).toBeGreaterThanOrEqual(later.parts.legacy);
			}),
		);
	});

	it("J3: a title, an award and a year as a starter add as soon as they are won", async () => {
		await fc.assert(
			fc.property(
				past,
				levels,
				fc.constantFrom(...HONOUR_EVENTS),
				fc.constantFrom(...AWARD_KINDS),
				(won, level, event, award) => {
					const { points } = today(won, NOW, level);
					const year = NOW;
					const starterYears = won.starterYears.filter((own) => own !== year);
					for (const more of [
						{ ...won, titles: [...won.titles, { event, year }] },
						{ ...won, lostFinals: [...won.lostFinals, { event, year }] },
						{ ...won, awards: [...won.awards, { award, year }] },
					])
						expect(today(more, NOW, level).points).toBeGreaterThan(points);
					expect(
						today({ ...won, starterYears: [...starterYears, year] }, NOW, level)
							.points,
					).toBeGreaterThan(today({ ...won, starterYears }, NOW, level).points);
				},
			),
		);
		// Of the season in play and of the last one that closed, whole.
		expect(today(wonWorlds(NOW)).points).toBe(today(wonWorlds(NOW - 1)).points);
	});

	it("his level counts while he is a starter, and the year after", () => {
		const starter = { ...empty, starterYears: [NOW] };
		const ofLevel = (season: number) =>
			today(starter, season, 85).parts.level / SCALE;
		expect([NOW, NOW + 1, NOW + 2].map(ofLevel)).toEqual([5, 5, 0]);
		expect(today(empty, NOW, 85).points).toBe(0);
	});

	it("J4: a legend stays one after years without playing, and an MVP makes a young one popular", () => {
		const won: WonByYear = {
			...empty,
			titles: Array.from({ length: 5 }, () => ({ event: "worlds", year: NOW })),
		};
		const legacy = popularity(recordOf(won, 0));
		expect(legacy.level).toBe("legend");
		expect(today(won, NOW).level).toBe("star");
		expect(today(won, NOW + 10).level).toBe("popular");

		const young: WonByYear = {
			...empty,
			awards: [
				{ award: "leagueMvp", year: NOW },
				{ award: "finalsMvp", year: NOW },
				{ award: "allPro1", year: NOW },
			],
			starterYears: [NOW],
		};
		expect(today(young, NOW, 80).level).toBe("popular");
		expect(popularity(recordOf(young, 80)).level).toBe("known");
	});

	test.each([
		[3, "unknown"],
		[4, "known"],
		[8, "known"],
		[9, "popular"],
		[17, "popular"],
		[18, "star"],
		[500, "star"],
	] as const)("J4: %i points today: %s", (points, level) => {
		// Five years as a starter too long ago leave a point.
		const won = {
			...empty,
			starterYears: Array.from({ length: points * 5 }, () => NOW - 9),
		};
		expect(today(won)).toMatchObject({ points: fromInt(points), level });
	});

	it("J5: whether he streams still follows the legacy", () => {
		const won = wonWorlds(NOW - 10);
		const twice = { ...won, titles: [...won.titles, ...won.titles] };
		expect(today(twice).level).toBe("known");
		expect(hostsStream(popularity(recordOf(twice, 0)).points)).toBe(true);
	});

	it("the breakdown adds up to the points", async () => {
		await fc.assert(
			fc.property(past, levels, (won, level) => {
				const { points, parts } = today(won, NOW, level);
				expect(Object.values(parts).reduce((a, b) => a + b, 0)).toBe(points);
			}),
		);
	});
});
