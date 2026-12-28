import { z } from "zod";
import { timelineGames, timelineProvenance } from "./real-timelines.ts";

/** Plays by the minute they start in, from 2:00 to 13:59. */
const byMinute = z
	.array(z.number().int().min(0))
	.length(12)
	.refine((counts) => counts.some((n) => n > 0));

/**
 * When the pros' early plays happen (#1301), from the same timelines as
 * `realTimelinesSchema`. Only counts over many games. Apart from
 * `pro-plays.json`, which stays under 6,000 characters. The core reads it to
 * play matches, so any change to `pro-early.json` changes games and needs a
 * `SIM_VERSION` bump.
 */
export const realProEarlySchema = z.strictObject({
	provenance: timelineProvenance,
	games: timelineGames,
	/** Every death. */
	deaths: byMinute,
	/** The moments with a gank kill (K65). */
	ganks: byMinute,
	/** The fights of `earlyTrades` (K20): off the lanes and without a gank kill. */
	skirmishes: byMinute,
	/** The kills of `laneKills` (#540), of the three lanes. */
	laneKills: byMinute,
});

export type RealProEarly = z.infer<typeof realProEarlySchema>;
