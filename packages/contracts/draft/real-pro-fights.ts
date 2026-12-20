import { z } from "zod";
import { timelineGames, timelineProvenance } from "./real-timelines.ts";

const count = z.number().int().min(0);

/**
 * The fights of a phase by how many the side that lost more lost (1 to 5,
 * one row each), counted by the other side's deaths (0 to as many): an even
 * fight counts on the diagonal. Only fights of two or more deaths, so a
 * row of one death has no 1–0.
 */
const scores = z.tuple([
	z.tuple([z.literal(0), count]),
	z.array(count).length(3),
	z.array(count).length(4),
	z.array(count).length(5),
	z.array(count).length(6),
]);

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
