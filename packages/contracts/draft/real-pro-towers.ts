import { z } from "zod";
import { timelineGames, timelineProvenance } from "./real-timelines.ts";

const count = z.number().int().min(0);

/** A tower's falls and the seconds it stood exposed in a 5-minute span. */
const span = z.tuple([count, count]);
/** The spans from 15:00, 20:00, 25:00 and 30:00, and from 35:00 on. */
const spans = z.array(span).length(5);

/**
 * The pros' lane towers (#1478), from the same timelines as
 * `realTimelinesSchema`. Only counts over many games. Apart from
 * `pro-plays.json`, which stays under 6,000 characters (user, 14-12). The
 * core reads it to play matches, so any change to `pro-towers.json` changes
 * games and needs a `SIM_VERSION` bump.
 */
export const realProTowersSchema = z.strictObject({
	provenance: timelineProvenance,
	games: timelineGames,
	/**
	 * The outer towers, standing from the start, and the inner towers, exposed
	 * once their lane's outer tower is down: in each span, how many fell and
	 * the seconds they stood exposed.
	 */
	laneTowers: z
		.strictObject({ outer: spans, inner: spans })
		.refine(
			({ outer, inner }) =>
				outer.every(([falls], i) => falls > 0 && (inner[i]?.[1] ?? 0) > 0),
			"Each span needs outer falls and inner seconds: the core divides by them",
		),
});

export type RealProTowers = z.infer<typeof realProTowersSchema>;
