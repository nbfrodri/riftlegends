import { z } from "zod";
import { money } from "../finance";
import { clubFans } from "./finances";
import { boardObjective, competitionId, teamId } from "./schemas";

// `career.clubFans` (plan 30, fans and prestige; #2018): the fans of a club
// against those of its league, and why they moved in the last preseason.

/** What the board asks of each split, which follows the club's place. */
const target = boardObjective.options[0].shape.target;

/** Worlds first. */
const results = {
	titles: z.array(competitionId),
	lostFinals: z.array(competitionId),
};

const reason = z.strictObject({
	key: clubFans.shape.parts.keyof(),
	/** In dollars a year. */
	amount: z.int(),
	/** How much it counted, from 1 to 3; 0, too little to be told at a glance. */
	weight: z.int().min(0).max(3),
});

export const careerClubFans = z.strictObject({
	/** The season in play. */
	season: z.int(),
	team: teamId,
	/** No day of the season has been played: its news is still news. */
	preseason: z.boolean(),
	league: competitionId,
	/** Its place in the league by its fans, from 1. */
	place: z.int().min(1),
	/** Its share of the fans of the league, from 0 to 10,000. */
	share: z.int().min(0).max(10_000),
	/** What its fans and its sponsors bring in this season. */
	income: money,
	/** Every club of the league, from the first place. */
	clubs: z.array(z.strictObject({ team: teamId, fans: money })).min(1),
	/** `null` until the fans of the club move for the first time. */
	moved: z
		.strictObject({
			previousPlace: z.int().min(1),
			trend: z.enum(["grows", "steady", "falls"]),
			/** Against last season, in dollars. */
			change: z.strictObject({ fans: z.int(), sponsorship: z.int() }),
			/** They add up to `change.fans`; the one that counted most, first. */
			reasons: z.array(reason),
			/**
			 * The one that tells the change best; `null` if none goes its way, or if
			 * the place and the fans went opposite ways: another club moved more.
			 */
			main: reason.nullable(),
			/** Where it finished its league; `null` if nobody kept it. */
			placement: z.int().min(1).nullable(),
			/** What it won in the season that closed, and the finals it lost. */
			...results,
			/** The same of the other clubs of its league; who won most, first. */
			rivals: z.array(z.strictObject({ team: teamId, ...results })),
			/** Its most used players, from the best known. */
			squad: z.array(z.string().min(1)),
			/** What the board asks of each split now and in the place it had. */
			asked: z.strictObject({ now: target, before: target }).nullable(),
		})
		.nullable(),
});
export type CareerClubFans = z.infer<typeof careerClubFans>;
