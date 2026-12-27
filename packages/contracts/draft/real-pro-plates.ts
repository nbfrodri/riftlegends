import { z } from "zod";
import { timelineGames, timelineProvenance } from "./real-timelines.ts";

const count = z.number().int().min(0);

/** Groups of plates taken, and the seconds an outer tower stood to lose one. */
const rate = z.tuple([count, count]);
/** By the plates already off the tower: none to four. */
const byPlatesOff = z.tuple([rate, rate, rate, rate, rate]);
/** Groups that took one, two... plates, as many as the tower had left. */
const taken = (left: number) => z.array(count).length(left);
const sizes = z.tuple([taken(5), taken(4), taken(3), taken(2), taken(1)]);

/** Chances of groups need plates to take: the core draws both from the same tower. */
const lanes = z
	.strictObject({
		/** The groups that start from 2:00, 5:00, 8:00, 11:00 and 14:00 to 15:00. */
		rate: z.array(byPlatesOff).length(5),
		/** What those from 2:00, 11:00 and 14:00 took. */
		plates: z.array(sizes).length(3),
	})
	.refine(
		(found) =>
			[0, 1, 2, 3, 4].every((off) => {
				const groups = [0, 1, 2, 3, 4].map(
					(span) => found.rate[span]?.[off]?.[0] ?? 0,
				);
				const [a = 0, b = 0, c = 0, d = 0, e = 0] = groups;
				return [a + b + c, d, e].every(
					(all, span) =>
						(found.plates[span]?.[off] ?? []).reduce((x, y) => x + y, 0) ===
						all,
				);
			}),
		"Every group has its plates: the core draws them once there is one",
	);

/**
 * The plates the pros take of the outer towers before 15:00 (#2028), from the
 * same timelines as `realTimelinesSchema`. Only counts over many games: no
 * game, team or player is stored. A group is a team's plates of one tower, each
 * 30 s or less after the last; the fifth plate falls with the tower. The core
 * reads it to play matches, so any change to `pro-plates.json` changes games
 * and needs a `SIM_VERSION` bump.
 */
export const realProPlatesSchema = z.strictObject({
	provenance: timelineProvenance,
	games: timelineGames,
	/** The towers of top and bot, and those of mid, which fall far less. */
	side: lanes,
	mid: lanes,
});

export type RealProPlates = z.infer<typeof realProPlatesSchema>;
