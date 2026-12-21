import {
	MARKET_VALUE,
	STAFF_ATTRIBUTES,
	staffMember,
} from "@rift-legends/contracts";
import fc from "fast-check";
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

function width(value: number, quality: number, careerSeed = report.careerSeed) {
	const { min, max } = estimate(value, quality, { ...report, careerSeed });
	return max - min;
}

test("R1: nonnegative whole dollars enclose the value, including both limits", () => {
	fc.assert(
		fc.property(seed, dollars, rating, (careerSeed, amount, quality) => {
			for (const value of [
				MARKET_VALUE.limits.min,
				amount,
				MARKET_VALUE.limits.max,
			]) {
				const { min, max } = estimate(value, quality, {
					...report,
					careerSeed,
				});
				expect(Number.isSafeInteger(min) && Number.isSafeInteger(max)).toBe(
					true,
				);
				expect(0 <= min && min < value && value < max).toBe(true);
			}
		}),
	);
});

test("R2: each extra point reduces the width for the same person", () => {
	fc.assert(
		fc.property(
			seed,
			dollars,
			fc.integer({ min: 0, max: 99 }),
			(careerSeed, value, quality) => {
				expect(width(value, quality + 1, careerSeed)).toBeLessThan(
					width(value, quality, careerSeed),
				);
			},
		),
	);
});

test("R2-R3: half-width is 35% at zero, 27.5% without staff and 10% at 100", () => {
	expect(width(1_000_000, 0)).toBe(700_000);
	expect(width(1_000_000, appraiserQuality(emptyPositions(), []))).toBe(
		550_000,
	);
	expect(width(1_000_000, 100)).toBe(200_000);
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

test("R4: the same annual draw survives reloads and changes of value and quality", () => {
	fc.assert(
		fc.property(seed, dollars, rating, (careerSeed, value, quality) => {
			const context = { ...report, careerSeed };
			const first = estimate(value, quality, context);
			const shift = (amount: number, skill: number) => {
				const { min, max } = estimate(amount, skill, context);
				return min + max - 2 * amount;
			};
			const initial = shift(1_000_000, 100);
			expect(initial).not.toBe(0);
			expect(shift(2_000_000, 100)).toBe(2 * initial);
			expect(shift(1_000_000, 60)).toBe(2 * initial);
			expect(estimate(value, quality, structuredClone(context))).toEqual(first);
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

test("R5: only the bounds are visible and their midpoint never gives the value", () => {
	fc.assert(
		fc.property(seed, dollars, rating, (careerSeed, value, quality) => {
			const range = estimate(value, quality, { ...report, careerSeed });
			const { min, max } = range;
			expect(range).toStrictEqual({ min, max });
			expect(min + max).not.toBe(2 * value);
		}),
	);
});
