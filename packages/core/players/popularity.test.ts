import { AWARD_KINDS, HONOUR_EVENTS } from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it, test } from "vitest";
import { fromInt, SCALE } from "../math/fixed";
import {
	type HonourEvent,
	honourPoints,
	hostsStream,
	type PlayerRecord,
	popularity,
	popularityLevel,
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

	it("a title and a lost final always add", () => {
		fc.assert(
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

	it("an award and a year as a starter always add", () => {
		fc.assert(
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

	it("a higher peak level never lowers it, and only counts above 75", () => {
		fc.assert(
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

	it("the breakdown adds up to the points", () => {
		fc.assert(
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

	it("streams from «popular» up, never below", () => {
		fc.assert(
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
