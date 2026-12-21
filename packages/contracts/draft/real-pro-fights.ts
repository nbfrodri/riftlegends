import { z } from "zod";
import { fightTable } from "./real-pro-plays.ts";
import { timelineGames, timelineProvenance } from "./real-timelines.ts";

/** As `fightTable`, only fights of two or more deaths: a row of one death has no 1–0. */
const scores = fightTable.refine(([one]) => one[0] === 0, "No 1–0 fights");

/**
 * The pros' fights from 14:00 (#1471), from the same timelines as
 * `realTimelinesSchema`. Only counts over many games. Apart from
 * `pro-plays.json`, which stays under 6,000 characters (user, 14-12). The
 * core reads it to play matches, so any change to `pro-fights.json` changes
 * games and needs a `SIM_VERSION` bump.
 */
export const realProFightsSchema = z.strictObject({
	provenance: timelineProvenance,
	games: timelineGames,
	/** The scores of the fights that start from 14:00 to 25:00 and from 25:00 on. */
	scores: z.tuple([scores, scores]),
});

export type RealProFights = z.infer<typeof realProFightsSchema>;
