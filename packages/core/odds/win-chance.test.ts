import {
	STAFF_ATTRIBUTES,
	staffMember,
	winChance as winChanceSchema,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { idiv } from "../math/int";
import { bestAnalyst } from "../staff/analyst";
import { aiPositions, emptyPositions } from "../staff/positions";
import { ODDS_SAMPLES } from "./seeds";
import { draftEffect, type Estimate, winChance } from "./win-chance";

const member = (id: string, analysis: number, role = "analyst") =>
	staffMember.parse({
		id,
		team: "forge",
		name: id,
		knownRole: { role },
		attributes: {
			...Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, 50])),
			analysis,
		},
		languages: ["en"],
	});
const analyst = (rating: number) => ({ person: member("ana", 0).id, rating });

const ID = "lck/regular/w1-3";
const final = (won: number, change: Partial<Estimate> = {}): Estimate => ({
	series: ID,
	game: 1,
	won,
	samples: ODDS_SAMPLES,
	...change,
});

function rangeOf(estimate: Estimate, rating: number) {
	const chance = winChance(estimate, analyst(rating));
	if (chance.kind !== "range") throw new Error("a word with an analyst");
	return chance;
}
const widthOf = (estimate: Estimate, rating: number) => {
	const { low, high } = rangeOf(estimate, rating);
	return high - low;
};
function wordOf(won: number, samples: number) {
	const chance = winChance(final(won, { samples }), undefined);
	if (chance.kind !== "word") throw new Error("a range without an analyst");
	return chance.word;
}

const rating = fc.integer({ min: 0, max: 100 });
const series = fc.string({ minLength: 1, maxLength: 20 });
const game = fc.integer({ min: 1, max: 5 });
/** An estimate after any number of samples, the last one included. */
const estimates = fc
	.tuple(series, game, fc.integer({ min: 1, max: ODDS_SAMPLES }))
	.chain(([series, game, samples]) =>
		fc
			.integer({ min: 0, max: samples })
			.map((won): Estimate => ({ series, game, won, samples })),
	);

describe("with an analyst", () => {
	test("R1, R5: the range holds the estimate, in steps of 5 from 0 to 100", async () => {
		await fc.assert(
			fc.property(estimates, rating, (estimate, quality) => {
				const chance = rangeOf(estimate, quality);
				// The schema bounds both ends, their step and the keys.
				expect(winChanceSchema.parse(chance)).toEqual(chance);
				expect(chance.low * estimate.samples).toBeLessThanOrEqual(
					100 * estimate.won,
				);
				expect(chance.high * estimate.samples).toBeGreaterThanOrEqual(
					100 * estimate.won,
				);
			}),
		);
	});

	test("R1: at the edge it moves inside and keeps its width", () => {
		for (const quality of [0, 50, 100]) {
			const width = widthOf(final(ODDS_SAMPLES / 2), quality);
			for (const won of [0, 2, ODDS_SAMPLES - 2, ODDS_SAMPLES])
				expect(widthOf(final(won), quality)).toBe(width);
			expect(rangeOf(final(0), quality).low).toBe(0);
			expect(rangeOf(final(ODDS_SAMPLES), quality).high).toBe(100);
		}
	});

	test("R2: a better analyst's range lies inside the worse one's", async () => {
		await fc.assert(
			fc.property(estimates, rating, rating, (estimate, a, b) => {
				const worse = rangeOf(estimate, a < b ? a : b);
				const better = rangeOf(estimate, a < b ? b : a);
				expect(better.low).toBeGreaterThanOrEqual(worse.low);
				expect(better.high).toBeLessThanOrEqual(worse.high);
			}),
		);
	});

	test.each([
		[0, 35],
		[25, 30],
		[50, 25],
		[75, 20],
		[100, 15],
	])("R2: analysis %i gives a range of %i points", (quality, width) => {
		expect(widthOf(final(60), quality)).toBe(width);
	});

	test("R3: the estimate can be anywhere in the range", () => {
		// 50 % with a 25-point range: from 30-55 to 50-75, all as likely.
		const lows = new Map<number, number>();
		const total = 2000;
		for (let i = 0; i < total; i++) {
			const { low } = rangeOf(final(60, { series: `lck/regular/w${i}` }), 50);
			lows.set(low, (lows.get(low) ?? 0) + 1);
		}
		expect([...lows.keys()].sort((a, b) => a - b)).toEqual([
			30, 35, 40, 45, 50,
		]);
		// Five standard errors of a draw among five, around 400 each.
		const expected = total / 5;
		for (const count of lows.values())
			expect((count - expected) ** 2).toBeLessThan(5 ** 2 * expected * (4 / 5));
	});

	test("R3: the shift of a series tells nothing of the next one's", () => {
		// Consecutive fixtures differ only in the last characters of their id (#1927).
		const lows = Array.from(
			{ length: 3000 },
			(_, i) =>
				rangeOf(final(63, { series: `lck/regular/w1-${i}` }), 0).low - 35,
		);
		const mean = lows.reduce((sum, low) => sum + low, 0) / lows.length;
		const covariance = (lag: number) =>
			lows
				.slice(lag)
				.reduce(
					(sum, low, i) => sum + (low - mean) * ((lows[i] as number) - mean),
					0,
				) / lows.length;
		for (const lag of [1, 2, 3]) {
			// Five standard errors of independent draws, squared.
			expect((covariance(lag) / covariance(0)) ** 2).toBeLessThan(
				5 ** 2 / lows.length,
			);
		}
	});

	test("R3: it is the same on reload, and before and after the draft", async () => {
		await fc.assert(
			fc.property(estimates, rating, (estimate, quality) => {
				expect(rangeOf(structuredClone(estimate), quality)).toEqual(
					rangeOf(estimate, quality),
				);
			}),
		);
		// One shift per game: only a new estimate moves the range, never down
		// when the estimate rises.
		await fc.assert(
			fc.property(series, game, rating, (series, game, quality) => {
				let last = 0;
				for (let won = 0; won <= ODDS_SAMPLES; won++) {
					const { low } = rangeOf(final(won, { series, game }), quality);
					expect(low).toBeGreaterThanOrEqual(last);
					last = low;
				}
			}),
			{ numRuns: 20 },
		);
	});
});

describe("while the estimate runs (P4)", () => {
	test("is provisional until the last sample", () => {
		for (const person of [undefined, analyst(70)]) {
			expect(winChance(final(30, { samples: 60 }), person).provisional).toBe(
				true,
			);
			expect(winChance(final(60), person).provisional).toBe(false);
		}
	});

	test("the range narrows to the final width", async () => {
		await fc.assert(
			fc.property(series, rating, (series, quality) => {
				let last = 100;
				for (let samples = 1; samples <= ODDS_SAMPLES; samples++) {
					const won = idiv(samples, 2);
					const width = widthOf(final(won, { series, samples }), quality);
					expect(width).toBeLessThanOrEqual(last);
					last = width;
				}
				expect(last).toBe(widthOf(final(60), quality));
			}),
			{ numRuns: 20 },
		);
	});

	test("one standard error of what is left goes on each side", () => {
		// The rest of the samples move the estimate by 50 * sqrt(1/n - 1/120)
		// points at worst: 13.7, 7.9, 4.6 and 2.0, rounded up to 5.
		for (const [samples, margin] of [
			[12, 15],
			[30, 10],
			[60, 5],
			[100, 5],
		] as const) {
			expect(widthOf(final(samples / 2, { samples }), 100)).toBe(
				15 + 2 * margin,
			);
		}
	});
});

describe("without an analyst", () => {
	test.each([
		[73, "favorite"],
		[72, "even"],
		[60, "even"],
		[48, "even"],
		[47, "underdog"],
	])("R4: %i wins of 120 are %s", (won, word) => {
		expect(winChance(final(won), undefined)).toEqual({
			kind: "word",
			word,
			provisional: false,
		});
	});

	test("R4: the opponent of a favorite is the underdog", async () => {
		const opposite = {
			favorite: "underdog",
			even: "even",
			underdog: "favorite",
		} as const;
		await fc.assert(
			fc.property(estimates, ({ won, samples }) => {
				expect(wordOf(samples - won, samples)).toBe(
					opposite[wordOf(won, samples)],
				);
			}),
		);
	});
});

describe("R6: the team's analyst", () => {
	const staff = [
		member("coach", 99, "headCoach"),
		member("ana", 60),
		member("bo", 80),
	];
	const chanceOf = (positions: Parameters<typeof bestAnalyst>[0]) =>
		winChance(final(60), bestAnalyst(positions, staff, "analysis"));

	test("outside a career, is the best one the content gives", () => {
		expect(chanceOf(aiPositions(staff).positions)).toMatchObject({
			kind: "range",
			analyst: "bo",
		});
	});

	test("in a career, is the one the manager put in the post", () => {
		const [coach, ana] = staff.map(({ id }) => id);
		if (!coach || !ana) throw new Error("no staff");
		expect(
			chanceOf({ ...emptyPositions(), analysts: [coach, ana] }),
		).toMatchObject({ kind: "range", analyst: "coach" });
	});

	test("without one, a head coach does not stand in: only the word", () => {
		const held = { ...emptyPositions(), headCoach: staff[0]?.id };
		expect(chanceOf(held)).toMatchObject({ kind: "word", word: "even" });
		expect(chanceOf(aiPositions([]).positions).kind).toBe("word");
	});
});

test("rejects an estimate without samples", () => {
	expect(() => winChance(final(0, { samples: 0 }), analyst(50))).toThrow(
		RangeError,
	);
	expect(() => winChance(final(0, { samples: 0 }), undefined)).toThrow(
		RangeError,
	);
});

describe("what the draft gave (#2258)", () => {
	// 11 points of 120 samples are 13.2 games, so it takes 14.
	test.each([
		[60, 74, "up"],
		[60, 73, "same"],
		[60, 60, "same"],
		[60, 47, "same"],
		[60, 46, "down"],
	] as const)("from %i to %i games won of 120: %s", (before, after, effect) => {
		expect(draftEffect(before, after)).toBe(effect);
	});

	test("the other team gets the opposite", async () => {
		const won = fc.integer({ min: 0, max: ODDS_SAMPLES });
		const opposite = { up: "down", down: "up", same: "same" } as const;
		await fc.assert(
			fc.property(won, won, (before, after) => {
				expect(draftEffect(ODDS_SAMPLES - before, ODDS_SAMPLES - after)).toBe(
					opposite[draftEffect(before, after)],
				);
			}),
		);
	});
});
