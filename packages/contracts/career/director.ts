import { z } from "zod";
import { contractMoney } from "../finance";
import { directorAtWork, directorLimit, directorLimits } from "./market";

// What the user sees of their sporting director (plan 30, D1 to D4 and U4;
// #1621). The commands are the market's.

/** The director in a negotiation, and what they kept once it is signed. */
export const directorWork = directorAtWork.extend({
	/**
	 * What each instruction left unspent; `null` without that instruction, or a
	 * fee to pay.
	 */
	saved: z
		.strictObject({
			salary: contractMoney.nullable(),
			fee: contractMoney.nullable(),
		})
		.nullable(),
	/**
	 * What keeps them from going on, or made them take the offer back: an
	 * instruction, or the limits of the club.
	 */
	stopped: z.enum([...directorLimit.options, "clubLimits"]).nullable(),
});
export type DirectorWork = z.infer<typeof directorWork>;

/** Who negotiates for the user, and within what. */
export const marketDirector = z.strictObject({
	/** `null` with the post empty or its holder away: the user negotiates. */
	director: directorAtWork
		.omit({ limits: true, own: true })
		.extend({
			/** How much over what is asked for they give, in tenths of a percent. */
			concession: z.int().min(0).max(100),
			/** The same with a free agent, whatever the level. */
			freeConcession: z.int().min(0).max(100),
		})
		.nullable(),
	/** Someone has the post but is out on a search (plan 58). */
	away: z.boolean(),
	/** What they can agree in an operation without its own, whoever they are. */
	limits: directorLimits,
});
export type MarketDirector = z.infer<typeof marketDirector>;

/**
 * Why `market.delegate` starts nothing: the `reason` of its `wrong-action`.
 * `alreadyStarted`: the talks are the user's, or wait for an answer. `noFigure`:
 * whoever it is asked for nothing that would do. The others are the instruction
 * that stops them.
 */
export type DirectorRefusal =
	| "noDirector"
	| "ownContract"
	| "alreadyStarted"
	| "noFigure"
	| "maxSalary"
	| "years"
	| "maxFee";
