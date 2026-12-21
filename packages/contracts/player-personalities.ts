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

/** Initial relative weights, pending calibration against transfers (M4). */
export const PLAYER_PERSONALITIES = {
	ambitious: { ...balanced, ambition: 2 },
	loyal: { ...balanced, loyalty: 2 },
	mercenary: { ...balanced, money: 2 },
	homebody: { ...balanced, home: 2 },
	competitor: { ...balanced, minutes: 2 },
	balanced,
} as const;

export type PlayerPersonality = keyof typeof PLAYER_PERSONALITIES;
export const DEFAULT_PLAYER_PERSONALITY = "balanced";
export const PLAYER_PERSONALITY_IDS = Object.keys(
	PLAYER_PERSONALITIES,
) as readonly PlayerPersonality[];
