import { z } from "zod";

/** What a player weighs when comparing offers (plan 17). */
export const DECISION_FACTORS = [
	"money",
	"ambition",
	"minutes",
	"home",
	"loyalty",
	"stability",
] as const;
export type DecisionFactor = (typeof DECISION_FACTORS)[number];

const balanced = {
	money: 1,
	ambition: 1,
	minutes: 1,
	home: 1,
	loyalty: 1,
	stability: 1,
} as const satisfies Record<DecisionFactor, number>;

/** Relative offer weights (plan 17) and fixed-point effects (plan 49). */
export const playerPersonalityProfile = z.strictObject({
	weights: z.record(z.enum(DECISION_FACTORS), z.int().positive()).readonly(),
	effects: z
		.strictObject({
			retirement: z.int().min(5_000).max(15_000),
		})
		.readonly(),
});

const profile = (weights: Record<DecisionFactor, number>, retirement: number) =>
	playerPersonalityProfile.parse({ weights, effects: { retirement } });

/** Keep the order stable: fictional players draw from these keys by seed. */
export const PLAYER_PERSONALITIES = {
	ambitious: profile({ ...balanced, ambition: 2 }, 11_500),
	loyal: profile({ ...balanced, loyalty: 2 }, 11_000),
	mercenary: profile({ ...balanced, money: 2 }, 8_500),
	homebody: profile({ ...balanced, home: 2 }, 10_000),
	competitor: profile({ ...balanced, minutes: 2 }, 7_500),
	balanced: profile(balanced, 10_000),
} as const;

export type PlayerPersonality = keyof typeof PLAYER_PERSONALITIES;
export const DEFAULT_PLAYER_PERSONALITY = "balanced";
export const PLAYER_PERSONALITY_IDS = Object.keys(
	PLAYER_PERSONALITIES,
) as readonly PlayerPersonality[];
