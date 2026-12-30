import { storedSetting } from "./stored-setting";

/** The playback speeds of a match (plan 08). */
export const MATCH_SPEEDS = ["0.25", "0.5", "1", "4", "16"] as const;
export type MatchSpeed = (typeof MATCH_SPEEDS)[number];

export const MATCH_SPEED_STORAGE_KEY = "riftlegends.matchSpeed";

export const defaultMatchSpeed: MatchSpeed = "1";

// A stored "4" reads back as the number 4, and "0.5" as 0.5.
const parse = (value: unknown): MatchSpeed | null =>
	typeof value === "number" || typeof value === "string"
		? (MATCH_SPEEDS.find((speed) => speed === String(value)) ?? null)
		: null;

/**
 * Settings > Match (plan 32, E3): the speed each series' games start at. A
 * change in the match lasts for the rest of that series only.
 */
export const matchSpeed = storedSetting(
	MATCH_SPEED_STORAGE_KEY,
	parse,
	defaultMatchSpeed,
);
