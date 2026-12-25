import { z } from "zod";
import { timelineGames, timelineProvenance } from "./real-timelines.ts";

const count = z.number().int().min(0);

/** Barons that fell and seconds they were up, with the chance in a whole minute. */
const rate = z.strictObject({
	taken: count,
	upSeconds: count,
	perMinuteBp: count.max(10_000),
});
/**
 * The first baron from 20:00, 21:00, 24:00, 25:00 and 30:00: the pros leave it
 * for a minute and then go for it more and more. The later ones, up to 30:00
 * and from there on: few are up before 25:00.
 */
const rates = z.strictObject({
	first: z.tuple([rate, rate, rate, rate, rate]),
	later: z.tuple([rate, rate]),
});

/** Barons the winner took and fights he won. */
const taken = z
	.tuple([count, count])
	.refine(
		([barons, fights]) => fights > 0 && barons <= fights,
		"The core divides by the fights, and each gives one baron at most",
	);
/** By the players the winner has up over the rival: 1, 2 and 3 or more. */
const byLead = z.tuple([taken, taken, taken]);

/**
 * How the pros take the baron (#2005), from the same timelines as
 * `realTimelinesSchema`. Only counts over many games. Apart from
 * `timelines.json` because the core reads it to play matches: any change to
 * `pro-barons.json` changes games and needs a `SIM_VERSION` bump.
 */
export const realProBaronsSchema = z.strictObject({
	provenance: timelineProvenance,
	games: timelineGames,
	/** Away from a won fight. */
	quiet: rates,
	/**
	 * In the 60 s after a lone kill, while its side has more players up
	 * (#1982).
	 */
	picked: rates,
	/**
	 * The team fights won with the baron up and the rival's base shut that leave
	 * the winner with more players up, and those after which he takes it within
	 * 60 s and before the next won fight. Out are the ones that end the game in
	 * those 60 s without it. The spans of the first are those of `quiet`.
	 */
	fights: z.strictObject({
		first: z.tuple([byLead, byLead, byLead, byLead, byLead]),
		later: byLead,
	}),
});

export type RealProBarons = z.infer<typeof realProBaronsSchema>;
