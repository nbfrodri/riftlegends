import { z } from "zod";
import { towerSpan } from "./real-pro-towers.ts";
import { timelineGames, timelineProvenance } from "./real-timelines.ts";

/** The spans from 20:00, 25:00 and 30:00, and from 35:00 on. */
const spans = z.array(towerSpan).length(4);
const exposed = spans.refine(
	(all) => all.every(([, seconds]) => seconds > 0),
	"The core divides by the seconds",
);

/**
 * The pros' inner towers from 20:00 by the reach of a push of the team that
 * takes them, few defenders up or the baron's buff (#1848), from the same
 * timelines as `realTimelinesSchema`. Only counts over many games. Apart
 * from `pro-towers.json`, which stays under 1,000 characters. The core reads
 * it to play matches, so any change to `pro-inner-towers.json` changes games
 * and needs a `SIM_VERSION` bump.
 */
export const realProInnerTowersSchema = z.strictObject({
	provenance: timelineProvenance,
	games: timelineGames,
	/** The outer towers with reach: how many fell and the seconds they stood exposed. */
	outerWithReach: spans.refine(
		(all) => all.every(([falls]) => falls > 0),
		"The core divides by the falls",
	),
	/** The inner towers, exposed once their lane's outer tower is down, with reach. */
	withReach: exposed,
	/** The same ones without it. */
	withoutReach: exposed,
});

export type RealProInnerTowers = z.infer<typeof realProInnerTowersSchema>;
