import { z } from "zod";
import { timelineGames, timelineProvenance } from "./real-timelines.ts";

const count = z.number().int().min(0);

/** How many times something happened and the seconds it could have. */
const rate = z
	.tuple([count, count])
	.refine(
		([taken, seconds]) => taken > 0 && seconds > 0,
		"The core divides by the seconds, and a rate of nothing never happens",
	);
/** By lanes of the rival open, their inner tower down: one, two and three, unless said. */
const byLanes = z.tuple([rate, rate, rate]);
/** By three, four and five defenders up. */
const byDefenders = z.tuple([rate, rate, rate]);

/** Those that ended so, and all of them. */
const share = z
	.tuple([count, count])
	.refine(
		([part, whole]) => whole > 0 && part <= whole,
		"The core divides by the whole, and no part is larger",
	);
/** Without the baron's buff, and with it from 30 s after the baron. */
const byBuff = z.strictObject({ alone: share, buffed: share });

/**
 * How the pros siege the base (#1951), from the same timelines as
 * `realTimelinesSchema`. Only counts over many games. The core reads it to
 * play matches, so any change to `pro-base.json` changes games and needs a
 * `SIM_VERSION` bump. "Numbers" are two defenders up at most, or three
 * against a lead of two.
 */
export const realProBaseSchema = z.strictObject({
	provenance: timelineProvenance,
	games: timelineGames,
	/**
	 * The outer towers a team took without the numbers or the baron's buff, by
	 * second one stood before it, from 15:00, 20:00 and 25:00 (#2005).
	 */
	outerWithoutReach: z.tuple([rate, rate, rate]),
	/**
	 * The base turrets a team took from 20:00 to its first inhibitor without
	 * the numbers or the baron's buff, by lane second exposed, and those its
	 * first inhibitor followed within 15 s (#1848, #1951).
	 */
	baseWithoutReach: z.strictObject({ turrets: byLanes, followed: share }),
	/**
	 * The first inhibitors taken with the baron's buff, from 30 s after the
	 * baron, by second with it: against the rival's defence and with the
	 * numbers.
	 */
	baronSieges: z.strictObject({ even: byLanes, numbers: byLanes }),
	/** The outer and inner towers taken with the baron's buff, from 30 s after the baron (#2027). */
	baronTowers: z.strictObject({
		/** Outer ones without the numbers, by second one stood. */
		outer: rate,
		/** Inner ones without the numbers, by second one stood exposed: with none, one and two lanes open. */
		inner: byLanes,
		/** Inner ones without the numbers and with them, by second one stood exposed, from 20:00, 25:00 and 30:00. */
		innerBySpan: z.strictObject({
			even: z.tuple([rate, rate, rate]),
			numbers: z.tuple([rate, rate, rate]),
		}),
		/** Fights of two or more deaths won with an inner tower exposed, and those it followed within 60 s: with none, one and two lanes open. */
		afterFight: z.tuple([share, share, share]),
		/** Of those followed by one, those with a second in the same 60 s: with none and one lane open. */
		second: z.tuple([share, share]),
	}),
	/**
	 * The sieges of the nexus: a nexus tower taken with none in the 60 s
	 * before. They end the game when it is over within 60 s.
	 */
	nexusSieges: z.strictObject({
		/** Those started without the numbers, by second with the rival's base open. */
		starts: z.strictObject({ alone: byDefenders, buffed: byDefenders }),
		/** Of those, the ones with a fight (two or more deaths) within 30 s. */
		fights: byBuff,
		/** Of those fights, the ones its besieger won that ended the game. */
		won: byBuff,
		/** Of the sieges without a fight, those that ended the game. */
		quiet: byBuff,
		/** Of the sieges with the numbers, those that ended the game: with them for 14 s more, and for less. */
		numbers: z.strictObject({ long: share, short: share }),
	}),
	/**
	 * The barons and elders taken while the winner of a fight of two or more
	 * deaths pressed his numbers, by second they were up: the baron with the
	 * rival's base open, the elder with it open and shut.
	 */
	pits: z.strictObject({ baron: rate, elderOpen: rate, elderShut: rate }),
	/**
	 * Of the barons that fell while the winner of a fight of two or more deaths
	 * pressed his numbers and the rival's jungler had been up since it ended,
	 * those the rival took (#1924).
	 */
	stolenBarons: share,
});

export type RealProBase = z.infer<typeof realProBaseSchema>;
