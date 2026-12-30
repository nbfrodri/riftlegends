import { z } from "zod";
import { timelineGames, timelineProvenance } from "./real-timelines.ts";

/** The log odds a 1 % lead in gold adds to taking one, per 10,000, and the takes it comes from. */
const weight = z.strictObject({
	takes: z.int().positive(),
	slope: z.int().positive(),
});
/** By when it is taken: from 5:00 to 15:00, to 20:00, and from 15:00 to the end (#1926). */
const bySpan = z.strictObject({
	until15: weight,
	until20: weight,
	from15: weight,
});

/**
 * How much the pros' gold weighs by the clock (#1301), from the same timelines
 * as `realTimelinesSchema`. Only slopes over many games. The core does not
 * read it: `EARLY_WEIGHT` (`contests/gold.ts`) comes from this measure.
 */
export const realProGoldSchema = z.strictObject({
	provenance: timelineProvenance,
	games: timelineGames,
	/** The games with both teams known, the ones that count. */
	matched: z.int().positive(),
	/** Fights of two or more deaths with a winner. */
	fight: bySpan,
	/** Plates and towers. */
	siege: bySpan,
	/** Dragons, grubs and barons. */
	objective: bySpan,
});

export type RealProGold = z.infer<typeof realProGoldSchema>;
