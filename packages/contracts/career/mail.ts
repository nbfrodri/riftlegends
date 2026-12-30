import { z } from "zod";
import { contractMoney, money } from "../finance";
import { playerId, staffId } from "../ids";
import { ROLES } from "../roles";
import { dilemmaAbout, dilemmaChoice, openDilemma } from "./dilemmas";
import { marketOfferId, offerAsk, openRequest } from "./market";
import { boardObjective, competitionId, offerId, teamId } from "./schemas";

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

/** The open decision of plan 55, unless the press or the fans ask. */
const dilemmaMessage = message.extend({
	kind: z.literal("dilemma"),
	...dilemmaAbout,
});

/** What waits for the user's answer, by deadline (E1 to E4). */
export const waitingMail = z.array(
	z.union([
		offersMessage,
		counterMessage.extend({ player: playerId }),
		counterMessage.extend({ staff: staffId }),
		requestsMessage,
		benchMessage,
		dilemmaMessage,
	]),
);
export type WaitingMail = z.infer<typeof waitingMail>;
export type MailMessage = WaitingMail[number];

/** The most messages of a page, and the most facts it is told from (G5). */
export const MAIL_PAGE = 30;
export const MAIL_PAGE_FACTS = 60;

/** Where a message is among those kept: the newest have the last positions. */
export const mailCursor = z.strictObject({
	/** The last fact of the message. */
	position: z.int().min(0),
	id: z.string().min(1).max(256),
});
export type MailCursor = z.infer<typeof mailCursor>;

/** The last fact that told the user something they did not do themselves. */
const news = z.int().min(0).nullable();

const kept = mailCursor.extend({
	news,
	/** The club the user managed; `null` if they had none. */
	team: teamId.nullable(),
	/** The season and its day of the last fact. */
	year: z.int(),
	day: z.int(),
});

/** Other clubs wanted one of the user's players. */
const keptOffers = kept.extend({
	kind: z.literal("offers"),
	player: playerId,
	/** The one that took him first, and then the highest. */
	offers: z
		.array(
			z.strictObject({
				club: teamId,
				fee: contractMoney,
				clause: z.boolean(),
				/** `stayed`: his club let him go and he said no. */
				outcome: z.enum([
					"sold",
					"stayed",
					"refused",
					"withdrawn",
					"expired",
					"left",
				]),
			}),
		)
		.min(1),
});

/** Someone asked for more, or was free and answered days later. */
const keptTalks = kept.extend({
	kind: z.literal("talks"),
	/** Their club, the user's in a renewal; `null` if they were free. */
	club: teamId.nullable(),
	fee: contractMoney,
	salary: contractMoney,
	outcome: z.enum(["signed", "refused", "withdrawn", "expired", "left"]),
});

/** What players of the user's asked for on the same day. */
const keptRequests = kept.extend({
	kind: z.literal("requests"),
	asks: openRequest.shape.kind,
	players: z
		.array(
			z.strictObject({
				player: playerId,
				outcome: z.enum(["met", "refused", "expired", "withdrawn", "left"]),
			}),
		)
		.min(1),
});

/** Another club wanted the user as its manager. */
const keptBench = kept.extend({
	kind: z.literal("bench"),
	club: teamId,
	outcome: z.enum(["accepted", "declined", "expired"]),
});

/** The board's verdict on an objective. */
const keptObjective = kept.extend({
	kind: z.literal("objective"),
	objective: boardObjective,
	met: z.boolean(),
	placement: z.int().min(1).optional(),
	qualified: competitionId.nullable().optional(),
});

/** Another club paid the clause of someone of the user's staff. */
const keptPoached = kept.extend({
	kind: z.literal("poached"),
	staff: staffId,
	club: teamId,
	fee: money,
});

/** Someone of the user's staff is back from a search, or never will be. */
const keptSearch = kept.extend({
	kind: z.literal("search"),
	staff: staffId,
	role: z.enum(ROLES),
	/** The day they were due: with `staff` and the season, its list. */
	until: z.int(),
	/** `left`: another club took them halfway. */
	outcome: z.enum(["found", "nobody", "left", "seasonEnded"]),
	/** Those found, the best first. */
	players: z.array(playerId).max(5),
});

/** A decision the user was asked for. */
const keptDilemma = kept.extend({
	kind: z.literal("dilemma"),
	...dilemmaAbout,
	option: dilemmaChoice,
	/** The id of the split it was about. */
	objective: openDilemma.shape.objective,
	/** `void`: the question came to nothing. */
	outcome: z.enum(["answered", "silent", "left", "void"]),
});

/** Whose contracts end with the season, or have ended with it (N4). */
const keptEnding = kept.extend({
	kind: z.literal("ending"),
	/** Whether they have already left. */
	over: z.boolean(),
	players: z.array(playerId),
	staff: z.array(staffId),
});

/** What the mail keeps to read, the newest first (G1 to G5). */
export const keptMail = z.strictObject({
	messages: z
		.array(
			z.union([
				keptOffers,
				keptTalks.extend({ player: playerId }),
				keptTalks.extend({ staff: staffId }),
				keptRequests,
				keptBench,
				keptObjective,
				keptPoached,
				keptEnding,
				keptDilemma,
				keptSearch,
			]),
		)
		.max(MAIL_PAGE),
	/** Where the next page starts; `null` in the last one. */
	next: mailCursor.nullable(),
	/** The `news` of each message of `career.waitingMail`, by its id. */
	waiting: z.record(z.string(), news),
	/** How many facts the career has: the mark of who has seen it all (G6). */
	end: z.int().min(0),
});
export type KeptMail = z.infer<typeof keptMail>;
export type KeptMessage = KeptMail["messages"][number];

/**
 * Whether a message tells something new to who saw the first `seen` facts of
 * the career. Without a mark nothing is new, so an old career opens the same.
 */
export const isNewMail = (
	{ news }: Pick<KeptMessage, "news">,
	seen: number | undefined,
) => seen !== undefined && news !== null && news >= seen;
