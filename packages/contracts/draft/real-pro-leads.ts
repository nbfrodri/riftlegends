import { z } from "zod";
import { takenOf } from "./real-pro-barons.ts";
import { timelineGames, timelineProvenance } from "./real-timelines.ts";

const count = z.number().int().min(0);
/** Per 10,000, over 0: the core multiplies by it. */
const factor = count.min(1).max(50_000);

/** How many times something happened and the seconds it could have. */
const rate = z
	.tuple([count, count])
	.refine(
		([taken, seconds]) => taken > 0 && seconds > 0,
		"The core divides by the seconds, and a rate of nothing never happens",
	);
/** From 15:00, 20:00, 25:00 and 30:00. */
const bySpan = z.tuple([rate, rate, rate, rate]);

const share = count.min(1).max(10_000);
/** By lanes of the loser open, their inner tower down: none to three. */
const byLanes = z.tuple([share, share, share, share]);
/** By the players the winner has up over the loser: two, three and four or more. */
const byLead = z.tuple([byLanes, byLanes, byLanes]);

/** What the gold does to the odds of a share: with level gold, and what each 1 % ahead multiplies them by. */
const oddsByGold = z.strictObject({
	levelBp: factor,
	perPercentBp: factor.min(10_000),
});

/** How often each number of deaths, from none, comes to so many defenders. */
const deaths = <T extends [typeof count, ...(typeof count)[]]>(...of: T) =>
	z
		.tuple(of)
		.refine((cases) => cases.some((n) => n > 0), "The core draws from them");

/**
 * What the pros do with what they have won (#2073), from the same timelines as
 * `realTimelinesSchema`. Only counts and effects over many games. The core
 * reads it to play matches: any change to `pro-leads.json` changes games and
 * needs a `SIM_VERSION` bump. "Numbers" are those of `realProBaseSchema`.
 */
export const realProLeadsSchema = z.strictObject({
	provenance: timelineProvenance,
	games: timelineGames,
	/**
	 * Share, per 10,000, of the fights of two deaths or more won from 25:00 and
	 * from 30:00 that end the game within 60 s, with two players or more up at
	 * the last death, no inhibitor of the loser down and one of its outer
	 * towers down. Fitted with one effect each of the lanes, the
	 * players and the minute: some cells have few fights. `perSecondBp` is what
	 * their odds multiply by, with three dead or more, for each second over 40
	 * the third latest has left to be back; the shares are at those 40.
	 */
	closings: z.strictObject({
		shares: z.tuple([byLead, byLead]),
		perSecondBp: factor.min(10_000),
	}),
	/**
	 * In those that end the game, how many of the loser die from the fight on,
	 * by how many there were to defend as the first nexus tower fell, one to
	 * four: up, or dead since the fight.
	 */
	closingDefenders: z.tuple([
		deaths(count, count),
		deaths(count, count, count),
		deaths(count, count, count, count),
		deaths(count, count, count, count, count),
	]),
	/**
	 * The first inhibitors taken with the numbers and without the baron's buff,
	 * by second with them, with one, two and three lanes open. Out are the 60 s
	 * of the fights of `closings` that end the game.
	 */
	firstInhibitors: z.tuple([rate, rate, rate]),
	/** The inner towers taken without the baron's buff, by second one stood exposed, out of those same 60 s. */
	innerTowers: z.strictObject({ even: bySpan, numbers: bySpan }),
	/**
	 * The odds that the winner of a fight takes the first baron, over those of
	 * the share of his fights (`realProBaronsSchema`): with level gold, and what
	 * each 1 % of gold ahead multiplies them by.
	 */
	baronAfterFight: oddsByGold,
	/**
	 * The lone kills with the baron up that leave their side with more players
	 * up, out of the minute of a team fight, and those after which it takes it
	 * within 60 s, level again or not: with the first one, by the spans of
	 * `quiet`, and with a later one. `seconds` is when it falls, in tens of
	 * seconds. `gold` and `junglerBp`, the rival's jungler dead, are what they
	 * do to the odds of those shares.
	 */
	baronAfterPick: z.strictObject({
		first: z.tuple([takenOf, takenOf, takenOf, takenOf, takenOf]),
		later: z.tuple([takenOf, takenOf]),
		seconds: z
			.tuple([count, count, count, count, count, count])
			.refine((all) => all.some((n) => n > 0), "The core draws from them"),
		gold: z.strictObject({ first: oddsByGold, later: oddsByGold }),
		junglerBp: factor.min(10_000),
	}),
	/** What the elder's buff adds to the log odds of winning a fight, per 10,000, with the soul that comes with it apart. */
	elder: factor,
});

export type RealProLeads = z.infer<typeof realProLeadsSchema>;
