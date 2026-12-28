import { z } from "zod";
import { contractMoney } from "../finance";
import { playerId, staffId } from "../ids";
import { marketOfferId, offerAsk, openRequest } from "./market";
import { offerId, teamId } from "./schemas";

// The manager's mail (plan 56): one message per matter. It only carries who,
// a figure and a day, so no text can give anybody's reasons (X1).

const message = z.strictObject({
	/** The same while the matter is open, whatever its rounds. */
	id: z.string().min(1),
	/** The last season day to answer it; `null` if there is no hurry. */
	day: z.int().nullable(),
});

/** Other clubs want one of the user's players. */
const offersMessage = message.extend({
	kind: z.literal("offers"),
	player: playerId,
	/** Every open offer for him, the highest first. */
	offers: z.array(marketOfferId).min(1),
	/** The club, the fee and whether it pays the clause, of the highest. */
	club: teamId,
	fee: contractMoney,
	clause: z.boolean(),
});

/** Someone asks for more in an offer of the user's. */
const counterMessage = message.extend({
	kind: z.literal("counter"),
	offerId: marketOfferId,
	/** The club of the person, the user's in a renewal; `null` if they are free. */
	club: teamId.nullable(),
	...offerAsk.shape,
});

/** Players of the user's who asked for the same on the same day. */
const requestsMessage = message.extend({
	kind: z.literal("requests"),
	asks: openRequest.shape.kind,
	players: z.array(playerId).min(1),
});

/** Another club wants the user as its manager. */
const benchMessage = message.extend({
	kind: z.literal("bench"),
	offerId,
	club: teamId,
});

/** What waits for the user's answer, by deadline (E1 to E4). */
export const waitingMail = z.array(
	z.union([
		offersMessage,
		counterMessage.extend({ player: playerId }),
		counterMessage.extend({ staff: staffId }),
		requestsMessage,
		benchMessage,
	]),
);
export type WaitingMail = z.infer<typeof waitingMail>;
export type MailMessage = WaitingMail[number];
