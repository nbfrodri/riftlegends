import {
	PLAYER_PERSONALITIES,
	PLAYER_PERSONALITY_IDS,
} from "@rift-legends/contracts";
import fc from "fast-check";
import { expect, it } from "vitest";
import { retirementByPersonality } from "./personality";

it("X2: retirement reads its own row independently of offer weights", () => {
	fc.assert(
		fc.property(
			fc.integer({ min: 5_000, max: 15_000 }),
			fc.integer({ min: 1, max: 100 }),
			(retirement, money) => {
				const { weights } = PLAYER_PERSONALITIES.loyal;
				const catalog = {
					...PLAYER_PERSONALITIES,
					loyal: { weights, effects: { retirement } },
				};
				const result = retirementByPersonality(10_000, "loyal", catalog);
				expect(result.value).toBe(retirement);
				expect(
					retirementByPersonality(10_000, "loyal", {
						...catalog,
						loyal: { ...catalog.loyal, weights: { ...weights, money } },
					}),
				).toEqual(result);
			},
		),
	);
});

it("X3: only the personality line changes for the same base", () => {
	const neutral = { value: 3_600, parts: [{ factor: "base", points: 3_600 }] };
	for (const name of ["balanced", "homebody"] as const) {
		expect(retirementByPersonality(3_600, name)).toEqual(neutral);
	}
	for (const [personality, effect, points] of [
		["competitor", "lessLikelyToRetire", -900],
		["ambitious", "moreLikelyToRetire", 540],
	] as const) {
		expect(retirementByPersonality(3_600, personality)).toEqual({
			value: 3_600 + points,
			parts: [
				...neutral.parts,
				{ factor: "personality", personality, effect, points },
			],
		});
	}
});

it("X4: the parts add up after rounding, including zero and ties to even", () => {
	for (const name of PLAYER_PERSONALITY_IDS) {
		for (const base of [0, 1, 2, 6, 2_397, 10_000]) {
			const { parts, value } = retirementByPersonality(base, name);
			expect(parts.reduce((sum, part) => sum + part.points, 0)).toBe(value);
		}
	}
	expect(retirementByPersonality(2, "competitor").value).toBe(2);
	expect(retirementByPersonality(6, "competitor").value).toBe(4);
});
