import { z } from "zod";
import { contractMoney, money } from "../finance";
import { playerId, staffId } from "../ids";
import { staffPost } from "../staff";
import { directorWork } from "./director";
import { managerProfile } from "./managers";
import { marketOfferId, marketTerms, offerKind } from "./market";
import { competitionId, teamId } from "./schemas";

// What the market of this window has left behind (plan 17, G1 and V1; #1887,
// #1888). The state forgets it, so the host reads it from the career's facts.
// Days count from January 1 of the season, and are `null` when an earlier
// version of the app did not write them.

/** The last word of each one; `null` if nobody asked them. */
const word = z.enum(["accept", "counter", "interested", "reject"]).nullable();

const closedView = z.strictObject({
	offerId: marketOfferId,
	from: teamId,
	/** Their club: `from` in a renewal, `null` for someone free. */
	to: teamId.nullable(),
	kind: offerKind,
	/** Those of the last round. */
	...marketTerms.shape,
	/** `expired`: whoever had the last turn let the window close. */
	outcome: z.enum(["signed", "refused", "withdrawn", "expired"]),
	club: word,
	person: word,
	/** What each one asked for in their last word, if it was a `counter`. */
	asked: z.strictObject({
		club: contractMoney.nullable(),
		person: contractMoney.nullable(),
	}),
	/** What their club did instead of answering, which ended the offer. */
	ended: z.enum(["renewed", "released"]).nullable(),
	/** The other club they signed for that day. */
	chose: teamId.nullable(),
	day: z.int().nullable(),
	/** The last round, if it was not the user's (plan 30, D4). */
	director: directorWork.exactOptional(),
});

/** The user's negotiations that are over in this window, the newest first. */
export const marketClosed = z.array(
	z.union([
		closedView.extend({ player: playerId }),
		closedView.extend({ staff: staffId, post: staffPost }),
	]),
);
export type MarketClosed = z.infer<typeof marketClosed>;

export const MOVE_REASONS = [
	/** The user's club made the offer. */
	"yours",
	"clause",
	/** Nobody played his position there. */
	"vacancy",
	"upgrade",
	"potential",
	"experience",
	"forSale",
	"expired",
	/** Its AI club did not want to renew him. */
	"letGo",
	"released",
	/** Its AI club needed his place or his wage. */
	"room",
	/** The facts of an earlier version do not tell. */
	"unknown",
] as const;

/** The moves of the players in the last window of each league. */
export const marketMoves = z.strictObject({
	/** The season its days count from. */
	year: z.int(),
	leagues: z.array(z.strictObject({ league: competitionId, since: z.int() })),
	/** The newest first. */
	moves: z.array(
		z.strictObject({
			player: playerId,
			from: teamId.nullable(),
			to: teamId.nullable(),
			fee: money,
			day: z.int().nullable(),
			reason: z.strictObject({
				kind: z.enum(MOVE_REASONS),
				/** The profile of whoever decided it, if it tipped the balance. */
				profile: managerProfile.nullable(),
			}),
		}),
	),
});
export type MarketMoves = z.infer<typeof marketMoves>;

/** Answered by the host, from the career's file. */
export const marketLogQueries = {
	"market.closed": z.strictObject({}),
	"market.moves": z.strictObject({}),
};
