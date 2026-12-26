import {
	MARKET_VALUE,
	STAFF_ATTRIBUTES,
	staffMember,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { emptyPositions } from "../staff/positions";
import { appraiserQuality, valueRange } from "./value-range";

const report = { careerSeed: 42, userTeam: "forge", person: "mid", year: 2026 };
const seed = fc.integer({ min: 0, max: 0xffffffff });
const dollars = fc.integer(MARKET_VALUE.limits);
const rating = fc.integer({ min: 0, max: 100 });

function estimate(value: number, quality: number, context = report) {
	return valueRange({ ...context, quality }, { value, parts: { base: value } });
}

test("R1: the range holds the value, in the steps the screens show", async () => {
	await fc.assert(
		fc.property(seed, dollars, rating, (careerSeed, amount, quality) => {
			for (const value of [
				MARKET_VALUE.limits.min,
				amount,
				MARKET_VALUE.limits.max,
			]) {
				const range = estimate(value, quality, { ...report, careerSeed });
				expect(0 < range.min && range.min <= value).toBe(true);
				expect(value <= range.max).toBe(true);
				for (const bound of [range.min, range.max])
					expect(
						bound %
							(bound < 40_000 ? 1000 : bound < 1_000_000 ? 10_000 : 100_000),
					).toBe(0);
			}
		}),
	);
});

test("R2: a better appraiser's range lies inside the worse one's", async () => {
	await fc.assert(
		fc.property(seed, dollars, rating, rating, (careerSeed, value, a, b) => {
			const context = { ...report, careerSeed };
			const worse = estimate(value, a < b ? a : b, context);
			const better = estimate(value, a < b ? b : a, context);
			expect(better.min).toBeGreaterThanOrEqual(worse.min);
			expect(better.max).toBeLessThanOrEqual(worse.max);
		}),
	);
	const { min, max } = estimate(5_000_000, 0);
	const best = estimate(5_000_000, 100);
	expect(best.max - best.min).toBeLessThan(max - min);
});

test("R2-R3: 35% either side at zero, 27.5% without staff and 10% at 100", () => {
	const vacant = appraiserQuality(emptyPositions(), []);
	for (const [quality, rate] of [
		[0, 0.35],
		[vacant, 0.275],
		[100, 0.1],
	] as const) {
		// Rounding outwards by up to $10,000 a side is under 2 points here.
		const context = { ...report, careerSeed: 1 };
		const { min, max } = estimate(600_000, quality, context);
		expect(max).toBeLessThan(1_000_000);
		const width = (max - min) / (max + min);
		expect(width).toBeGreaterThanOrEqual(rate);
		expect(width).toBeLessThan(rate + 0.02);
	}
});

function member(id: string, talentSpotting: number) {
	return staffMember.parse({
		id,
		team: "forge",
		name: id,
		knownRole: { role: "analyst" },
		attributes: {
			...Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, 50])),
			talentSpotting,
		},
		languages: ["en"],
	});
}

test("R3: only the best talent spotting in an occupied analyst slot counts", () => {
	const novice = member("novice", 0);
	const expert = member("expert", 92);
	const coach = member("coach", 100);
	const staff = [novice, expert, coach, member("unassigned", 99)];
	const positions = { ...emptyPositions(), headCoach: coach.id };
	expect(appraiserQuality(positions, staff)).toBe(30);
	positions.analysts.push(novice.id);
	expect(appraiserQuality(positions, staff)).toBe(0);
	positions.analysts.push(expert.id);
	expect(appraiserQuality(positions, staff)).toBe(92);
});

test("R4: the annual draw survives reloads and changes of value", async () => {
	await fc.assert(
		fc.property(seed, dollars, dollars, rating, (careerSeed, a, b, quality) => {
			const context = { ...report, careerSeed };
			const low = estimate(a < b ? a : b, quality, context);
			const high = estimate(a < b ? b : a, quality, context);
			expect(high.min).toBeGreaterThanOrEqual(low.min);
			expect(high.max).toBeGreaterThanOrEqual(low.max);
			expect(estimate(a, quality, structuredClone(context))).toEqual(
				estimate(a, quality, context),
			);
		}),
	);
});

test("R4: the draw distinguishes career, team, person, year and ID boundaries", () => {
	const original = estimate(1_000_000, 80);
	for (const change of [
		{ careerSeed: 43 },
		{ userTeam: "other" },
		{ person: "top" },
		{ year: 2027 },
		{ userTeam: "for", person: "gemid" },
	]) {
		expect(estimate(1_000_000, 80, { ...report, ...change })).not.toEqual(
			original,
		);
	}
});

test("R5: neither the width nor the midpoint tells the value", () => {
	// Values 20% apart give the very same range in different careers, so
	// knowing the appraiser's quality and both bounds does not settle it.
	const ranges = (value: number) =>
		new Set(
			Array.from({ length: 2000 }, (_, careerSeed) =>
				JSON.stringify(estimate(value, 30, { ...report, careerSeed })),
			),
		);
	for (const value of [100_000, 400_000, 5_000_000]) {
		const other = ranges((value * 6) / 5);
		expect([...ranges(value)].some((range) => other.has(range))).toBe(true);
	}
	expect(Object.keys(estimate(400_000, 30))).toEqual(["min", "max"]);
});
