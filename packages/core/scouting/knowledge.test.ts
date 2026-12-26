import {
	PLAYER_ATTRIBUTES,
	PLAYER_PERSONALITY_IDS,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { offerClubs } from "../career/offers";
import { max, min } from "../math/int";
import { agePeak } from "../players/age";
import {
	attributeRange,
	initialKnowledge,
	peakRange,
	personalityEstimate,
	playerKnowledge,
} from "./knowledge";

const report = {
	careerSeed: 42,
	userTeam: "forge",
	player: "shoal-mid",
	year: 2026,
	knowledge: 60,
};
const seed = fc.integer({ min: 0, max: 0xffffffff });
const points = fc.integer({ min: 0, max: 100 });
const attribute = fc.constantFrom(...PLAYER_ATTRIBUTES);

describe("scouted attributes", () => {
	it("S1: keeps the truth inside integer bounds, even at either extreme", async () => {
		await fc.assert(
			fc.property(
				seed,
				attribute,
				points,
				points,
				(careerSeed, key, value, knowledge) => {
					for (const rating of [0, value, 100]) {
						const { min, max } = attributeRange(
							{ ...report, careerSeed, knowledge },
							key,
							rating,
						);
						expect(Number.isInteger(min) && Number.isInteger(max)).toBe(true);
						expect(
							min >= 0 && min <= rating && rating <= max && max <= 100,
						).toBe(true);
						expect(max === min).toBe(knowledge === 100);
					}
				},
			),
		);
	});

	it("S2: more knowledge narrows the interval until it is exact", async () => {
		await fc.assert(
			fc.property(
				seed,
				attribute,
				points,
				points,
				(careerSeed, key, value, knowledge) => {
					const range = (k: number) =>
						attributeRange({ ...report, careerSeed, knowledge: k }, key, value);
					const current = range(knowledge);
					const next = range(min(100, knowledge + 1));
					expect(next.min).toBeGreaterThanOrEqual(current.min);
					expect(next.max).toBeLessThanOrEqual(current.max);
					expect(range(100)).toEqual({ min: value, max: value });
				},
			),
		);
		for (const [knowledge, width] of [
			[0, 20],
			[60, 8],
			[99, 1],
			[100, 0],
		] as const) {
			const { min, max } = attributeRange(
				{ ...report, knowledge },
				"vision",
				72,
			);
			expect(max - min).toBe(width);
		}
	});

	it("S3: repeats after reload and varies with every part of the annual draw", () => {
		const offsets = (context: typeof report) =>
			PLAYER_ATTRIBUTES.map((key) => attributeRange(context, key, 72).min);
		const original = offsets(report);
		expect(new Set(original).size).toBeGreaterThan(1);
		for (const change of [
			{ careerSeed: 43 },
			{ userTeam: "other" },
			{ player: "other" },
			{ year: 2027 },
		]) {
			expect(offsets({ ...report, ...change })).not.toEqual(original);
		}
		expect(offsets({ ...report })).toEqual(original);
		expect(offsets({ ...report, userTeam: "ab", player: "c" })).not.toEqual(
			offsets({ ...report, userTeam: "a", player: "bc" }),
		);
	});
});

describe("knowledge of a player", () => {
	it("S4: starts from the domestic division even for an international entrant", () => {
		const clubs = offerClubs([
			{ id: "top", region: "LCK", rank: 2 },
			{ id: "guest", region: "LCK", rank: 1, division: 2 },
		]);
		expect(clubs.map(({ division }) => initialKnowledge(division))).toEqual([
			60, 30,
		]);
		expect(initialKnowledge("soloQ")).toBe(0);
	});

	it("S5: signing reveals everything, leaving or going on loan retains knowledge", () => {
		const signed = playerKnowledge(30, true);
		expect(signed).toBe(100);
		expect(playerKnowledge(signed, false)).toBe(100);
		expect(playerKnowledge(47, false)).toBe(47);
	});

	it("S6: every outsider loses one step each preseason, even without visible changes", async () => {
		await fc.assert(
			fc.property(points, (known) => {
				expect(playerKnowledge(known, true, "development")).toBe(100);
				expect(playerKnowledge(known, false, "development")).toBe(
					max(0, known - 10),
				);
			}),
		);
	});
});

describe("S7: personal peak and personality", () => {
	it("narrows the years around the actual career peak, exact only at high knowledge", async () => {
		await fc.assert(
			fc.property(seed, points, (careerSeed, knowledge) => {
				const context = { ...report, careerSeed, knowledge };
				const actual = 25 + agePeak(careerSeed, report.player);
				const range = peakRange(context, 25);
				expect(range.min).toBeGreaterThanOrEqual(23);
				expect(range.max).toBeLessThanOrEqual(27);
				expect(peakRange({ ...context }, 25)).toEqual(range);
				expect(range.min <= actual && actual <= range.max).toBe(true);
				expect(range.min === range.max).toBe(knowledge >= 80);
				const next = peakRange(
					{ ...context, knowledge: min(100, knowledge + 1) },
					25,
				);
				expect(next.min).toBeGreaterThanOrEqual(range.min);
				expect(next.max).toBeLessThanOrEqual(range.max);
			}),
		);
	});

	it("keeps the peak fixed while annual estimates vary and narrow", () => {
		// A peak in the middle, so the estimates have room to vary.
		const own = { ...report, careerSeed: 43 };
		const actual = 25 + agePeak(own.careerSeed, own.player);
		const years = Array.from({ length: 20 }, (_, i) => own.year + i);
		const estimates = years.map((year) => peakRange({ ...own, year }, 25));
		expect(peakRange({ ...own, knowledge: 0 }, 25)).toEqual({
			min: 23,
			max: 27,
		});
		expect(new Set(estimates.map((range) => range.min)).size).toBeGreaterThan(
			1,
		);
		for (const range of estimates) {
			expect(range.max - range.min).toBe(1);
			expect(range.min <= actual && actual <= range.max).toBe(true);
		}
	});

	it("always gives a stable prediction with the truth among the candidates", () => {
		for (const [knowledge, confidence] of [
			[0, "low"],
			[39, "low"],
			[40, "medium"],
			[79, "medium"],
			[80, "high"],
			[100, "high"],
		] as const) {
			const context = { ...report, knowledge };
			for (const actual of PLAYER_PERSONALITY_IDS) {
				const estimate = personalityEstimate(context, actual);
				expect(personalityEstimate({ ...context }, actual)).toEqual(estimate);
				expect(estimate.confidence).toBe(confidence);
				expect(estimate.candidates).toContain(actual);
				expect(estimate.candidates).toContain(estimate.likely);
				if (confidence === "high") {
					expect(estimate.likely).toBe(actual);
					expect(estimate.candidates).toEqual([actual]);
				} else {
					expect(new Set(estimate.candidates).size).toBeGreaterThan(1);
				}
			}
		}
	});

	it("can be wrong before high confidence and stays exact for a recent former player", () => {
		for (const knowledge of [0, 60]) {
			const guesses = Array.from(
				{ length: 32 },
				(_, careerSeed) =>
					personalityEstimate({ ...report, knowledge, careerSeed }, "loyal")
						.likely,
			);
			expect(new Set(guesses).size).toBeGreaterThan(1);
		}
		const former = { ...report, knowledge: playerKnowledge(100, false) };
		expect(personalityEstimate(former, "loyal").likely).toBe("loyal");
		const peak = 25 + agePeak(former.careerSeed, former.player);
		expect(peakRange(former, 25)).toEqual({ min: peak, max: peak });
	});
});
