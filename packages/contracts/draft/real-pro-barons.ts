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

/** Barons a team took and the times it could: the fights it won, or the games with a second one. */
const taken = z
	.tuple([count, count])
	.refine(
		([barons, times]) => times > 0 && barons <= times,
		"The core divides by the times, and each gives one baron at most",
	);
/** By the players the winner has up over the rival: 1, 2 and 3 or more. */
const byLead = z.tuple([taken, taken, taken]);

/** Per 10,000: the rate with level gold over that of any, and what each 1 % of gold ahead multiplies it by. */
const rateByGold = z.strictObject({
	levelBp: count.min(1).max(20_000),
	perPercentBp: count.min(10_000).max(20_000),
});
/** What each 1 % of gold ahead adds to the log odds, per 10,000. */
const slope = count.min(1).max(10_000);
/** Log odds, per 10,000. */
const logOdds = count.min(1).max(50_000);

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
	/** The second barons that go to the team of the first, and the games with a second (#2069). */
	sameTeam: taken,
	/**
	 * What the gold does away from a won fight (#2069), the first baron apart
	 * from the later ones. The gold is both teams' total at the last
	 * five-minute mark.
	 */
	gold: z.strictObject({
		/** To the rate of `picked`, by the lead of the side that got the kill. */
		picked: z.strictObject({ first: rateByGold, later: rateByGold }),
		/** To who takes one of `quiet`. */
		quiet: z.strictObject({ first: slope, later: slope }),
	}),
	/**
	 * The fights of two deaths or more while a baron is on (#2069), seen from
	 * the side that has it: what it adds to its log odds of winning with level
	 * gold and as many players up, and what each 1 % of gold ahead does.
	 */
	holder: z.strictObject({ edge: logOdds, perPercent: slope }),
});

export type RealProBarons = z.infer<typeof realProBaronsSchema>;
