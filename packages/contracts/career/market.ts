import { z } from "zod";
import { defineFacts } from "../facts";
import { contractMoney, money, signedContract } from "../finance";
import { playerId, staffId } from "../ids";
import { DECISION_FACTORS } from "../player-personalities";
import { staffPost } from "../staff";
import { clubDecision } from "./club-decision";
import { teamId } from "./schemas";

// The market of a career (plan 17, N1 to N6; #1617): what its commands take,
// its facts tell and its state keeps of an offer. Offers name a player or,
// for the staff, a person and the post offered (plan 29, hiring).

/** The most rounds a club and a person negotiate in one window (P3). */
export const MAX_ROUNDS = 3;
/** The longest contract there is, the season in play included. */
export const MAX_CONTRACT_YEARS = 3;

/** `market-<year>-<window>-<club>-<person>`: up to two ids and a little more. */
export const marketOfferId = z.string().min(1).max(192);

/** The terms on the table: a fee for the club, and salary and years to sign. */
export const marketTerms = z.strictObject({
	fee: contractMoney,
	salary: contractMoney,
	/** Seasons of contract, the one in play included. */
	years: z.int().min(1).max(MAX_CONTRACT_YEARS),
});
export type MarketTerms = z.infer<typeof marketTerms>;

const playerContract = z.strictObject({ player: playerId });
const staffContract = z.strictObject({
	staff: staffId,
	post: staffPost.exactOptional(),
});
/** A player, or someone of the staff in a post: theirs, if it is not given. */
export const contractWith = z.union([playerContract, staffContract]);
export type ContractWith = z.infer<typeof contractWith>;

/**
 * What the user lets the sporting director agree in an operation (plan 30,
 * P5), in general or for that one: the most they can pay and how long the
 * contracts are. Without one of them, the club's own limits hold.
 */
export const directorLimits = z.strictObject({
	maxSalary: contractMoney.exactOptional(),
	years: marketTerms.shape.years.exactOptional(),
	maxFee: contractMoney.exactOptional(),
});
export type DirectorLimits = z.infer<typeof directorLimits>;
const ownInstructions = { instructions: directorLimits.exactOptional() };
export const directorLimit = directorLimits.keyof();
export type DirectorLimit = z.infer<typeof directorLimit>;

/** The director who made an offer, as they were and with what they were told. */
export const directorAtWork = z.strictObject({
	person: staffId,
	level: z.int().min(0).max(100),
	limits: directorLimits,
	/**
	 * The limits are this operation's own, whatever the general ones are. In the
	 * views, only while they still hold for its next round.
	 */
	own: z.literal(true).exactOptional(),
});
export type DirectorAtWork = z.infer<typeof directorAtWork>;

export const offerKind = z.enum(["transfer", "buyout", "sign", "renew"]);
export type MarketOfferKind = z.infer<typeof offerKind>;

interface Named {
	readonly player?: string | undefined;
	readonly staff?: string | undefined;
	readonly post?: unknown;
}
const namesOne = ({ player, staff }: Named) =>
	(player === undefined) !== (staff === undefined);

const component = z.strictObject({
	factor: z.enum(DECISION_FACTORS),
	weight: z.int(),
	points: z.int(),
});

/** What a player asks of his club (R1 to R3). */
const requestKind = z.enum(["renew", "minutes", "leave"]);
export type PlayerRequestKind = z.infer<typeof requestKind>;

const marketCatalog = defineFacts({
	/**
	 * `from` offers for someone of `to`, itself in a renewal or no club. The
	 * market also moves between two days with series, so it says its own `day`.
	 */
	"market.offerMade": {
		day: z.int().exactOptional(),
		offerId: marketOfferId,
		from: teamId,
		to: teamId.nullable(),
		player: playerId.exactOptional(),
		staff: staffId.exactOptional(),
		post: staffPost.exactOptional(),
		kind: offerKind,
		round: z.int().min(1).max(MAX_ROUNDS),
		...marketTerms.shape,
		/** The clause the contract would have. */
		buyout: contractMoney,
		/** Why an AI club makes it; the user's club gives no reasons. */
		decision: clubDecision.exactOptional(),
		/** Who makes it for the user, if not them (plan 30, D4). */
		director: directorAtWork.exactOptional(),
	},
	/** The user tells their director what they can agree from now on. */
	"market.instructed": { limits: directorLimits },
	/**
	 * An answer with what weighed in it; a club's has no factors. A free agent
	 * is `interested` until they choose. `withdrawn` is the offering club's,
	 * and `expired`, of who had to answer. The hidden threshold is never told.
	 */
	"market.offerAnswered": {
		/** As in `market.offerMade`. */
		day: z.int().exactOptional(),
		offerId: marketOfferId,
		by: z.enum(["club", "player", "staff"]),
		answer: z.enum([
			"accept",
			"reject",
			"counter",
			"interested",
			"expired",
			"withdrawn",
		]),
		/** The new instruction that withdraws an offer of the user's director. */
		limit: directorLimit.exactOptional(),
		/** The fee or the salary a counter asks for. */
		ask: contractMoney.exactOptional(),
		components: z.array(component).exactOptional(),
	},
	/** From no club, a signing; to none, a release. The fee is what was paid. */
	"market.transferred": {
		day: z.int().exactOptional(),
		player: playerId,
		from: teamId.nullable(),
		to: teamId.nullable(),
		fee: money,
		/** The last season of the contract signed; older facts lack it. */
		untilSeason: z.int().exactOptional(),
	},
	/** It says its own `day`, as `market.transferred`. */
	"contract.renewed": {
		day: z.int().exactOptional(),
		player: playerId.exactOptional(),
		staff: staffId.exactOptional(),
		team: teamId,
		contract: signedContract,
		/** Why an AI club renews him, as in its offers. */
		decision: clubDecision.exactOptional(),
	},
	/** Nobody renewed them: they leave `team` for no club (R5). */
	"contract.expired": {
		day: z.int().exactOptional(),
		player: playerId.exactOptional(),
		staff: staffId.exactOptional(),
		team: teamId,
		/** Why an AI club did not want him any more; none if he said no. */
		decision: clubDecision.exactOptional(),
	},
	/** `team` ends a contract before its time, which leaves the person free. */
	"contract.released": {
		day: z.int().exactOptional(),
		player: playerId.exactOptional(),
		staff: staffId.exactOptional(),
		team: teamId,
		/** Why an AI club does it, and with him before another. */
		decision: clubDecision.exactOptional(),
	},
	/**
	 * A player of the user's asks for something, with what weighs in how he
	 * sees his club. He waits up to and including the season day `until`.
	 */
	"player.requested": {
		missedSeason: z.literal(true).optional(),
		player: playerId,
		kind: requestKind,
		until: z.int(),
		components: z.array(component),
	},
	/**
	 * How a request ended. `expired`: nobody answered, which counts as a no.
	 * `withdrawn`: he no longer asks, as he left or renewed.
	 */
	"player.requestResolved": {
		player: playerId,
		kind: requestKind,
		answer: z.enum(["accept", "reject", "expired", "withdrawn"]),
	},
	/** A club puts one of its players up for sale, or takes him off it. */
	"market.listed": {
		player: playerId,
		listed: z.boolean(),
		/** Why an AI club does it: he asked to leave, or it lacks a position. */
		decision: clubDecision.exactOptional(),
	},
});

export const marketFacts = {
	schema: marketCatalog.schema
		.refine(
			(fact) =>
				(fact.type !== "market.offerMade" &&
					fact.type !== "contract.renewed" &&
					fact.type !== "contract.expired" &&
					fact.type !== "contract.released") ||
				namesOne(fact),
			{
				error:
					"an offer, a renewal, an ended contract or a release is of one person",
			},
		)
		.refine(
			(fact) =>
				fact.type !== "market.offerMade" ||
				(fact.staff === undefined) === (fact.post === undefined),
			{ error: "only the staff are offered a post" },
		)
		.refine(
			(fact) =>
				fact.type !== "market.offerAnswered" ||
				(fact.ask !== undefined) === (fact.answer === "counter"),
			{ error: "only a counter asks for a figure" },
		)
		.refine(
			(fact) =>
				fact.type !== "market.offerAnswered" ||
				fact.limit === undefined ||
				fact.answer === "withdrawn",
			{ error: "an instruction only withdraws an offer" },
		)
		.refine(
			(fact) =>
				fact.type !== "market.transferred" ||
				(fact.from !== null && fact.to !== null) ||
				(fact.from !== fact.to && fact.fee === 0),
			{ error: "someone without a club before or after moves for free" },
		),
};

/**
 * `open`: answered, the offering club may make another round. `interested`: a
 * free agent will choose. `received`: the user must answer for their club.
 * `over`: nothing more until the next window.
 */
const status = z.enum(["open", "interested", "received", "over"]);

export const offerAsk = z.strictObject({
	by: z.enum(["club", "player", "staff"]),
	amount: contractMoney,
});

const negotiation = z.strictObject({
	offerId: marketOfferId,
	/** The club that offers, whoever manages it. */
	from: teamId,
	/** The club of the person: `from` in a renewal, `null` for a free agent. */
	to: teamId.nullable(),
	kind: offerKind,
	round: z.int().min(1).max(MAX_ROUNDS),
	...marketTerms.shape,
	season: z.int(),
	/** The last window of the offering club's league to open (P4). */
	window: z.int().min(0),
	status,
	/** The figure of the last counter, while the offer is `open`. */
	asks: offerAsk.exactOptional(),
	/** An `over` offer that was signed; without it, it was refused (#1881). */
	signed: z.literal(true).exactOptional(),
	/** An `over` offer of the user's for someone who signed for another club. */
	lost: z.literal(true).exactOptional(),
	/** Who made its last round for the user, if not them. */
	director: directorAtWork.exactOptional(),
});

type Deal = Pick<
	z.infer<typeof negotiation>,
	"from" | "to" | "kind" | "fee" | "status" | "signed" | "lost"
>;
/** The clubs of each kind of offer, and who can be left to answer it. */
function isDeal({ from, to, kind, fee, status, signed, lost }: Deal) {
	if ((signed || lost) && status !== "over") return false;
	if (signed && lost) return false;
	const free = fee === 0;
	if (kind === "sign") return to === null && free && status !== "received";
	const settled = status !== "interested";
	if (kind === "renew")
		return to === from && free && settled && status !== "received";
	return to !== null && to !== from && settled;
}

/** An offer of the current window as the career's state keeps it. */
export const marketNegotiation = z.union([
	negotiation.extend({ player: playerId }).refine(isDeal),
	negotiation
		.extend({
			staff: staffId,
			post: staffPost,
			/** Whose analyst slot it takes: slots move when somebody leaves. */
			replaces: staffId.exactOptional(),
		})
		.refine(isDeal),
]);
export type MarketNegotiation = z.infer<typeof marketNegotiation>;

/** A request the user has not answered yet, as the career's home shows it. */
export const openRequest = z.strictObject({
	player: playerId,
	handle: z.string(),
	kind: requestKind,
	/** The last season day to answer it. */
	until: z.int(),
});

/** A request of the season. Answered ones stay, so nobody asks twice. */
const playerRequest = z.strictObject({
	/** Only when missing playoffs and internationals tipped the decision. */
	missedSeason: z.literal(true).optional(),
	player: playerId,
	kind: requestKind,
	/**
	 * The last window of his league to open when he asked; of a request to leave
	 * already met, when it was met.
	 */
	window: z.int().min(0),
	/** The last season day to answer it. */
	until: z.int(),
	status: z.enum(["open", "met", "refused"]),
});
export type PlayerRequest = z.infer<typeof playerRequest>;

/** What the state keeps of the market; a career saved before it has none. */
export const savedMarket = z.strictObject({
	/** One per club and person. */
	negotiations: z
		.array(marketNegotiation)
		.refine(
			(open) =>
				new Set(open.map(({ offerId }) => offerId)).size === open.length,
		),
	/** Players whose club refused an offer they wanted (N4). */
	unsettled: z.array(playerId),
	/** The season each player signed by a club in the career joined it. */
	joined: z.record(playerId, z.int()),
	/**
	 * The requests of the season, absent before #1618. Only the user's players
	 * wait for an answer: the AI clubs give theirs at once (#1763).
	 */
	requests: z
		.array(playerRequest)
		.refine((requests) => {
			const open = requests.filter(({ status }) => status === "open");
			return new Set(open.map(({ player }) => player)).size === open.length;
		})
		.exactOptional(),
	/** The last window of the user's league in which they asked, or passed. */
	askedWindow: z.int().min(0).exactOptional(),
	/** Players their club has up for sale. */
	listed: z.array(playerId).exactOptional(),
	/** Requests met less those refused, by player, in the club he is in. */
	treatment: z.record(playerId, z.int()).exactOptional(),
	/**
	 * Players of the user's whose contract got one more season as this one
	 * opened, since nobody else has their position; absent before #1886.
	 */
	extended: z.array(playerId).exactOptional(),
});
export type SavedMarket = z.infer<typeof savedMarket>;

/** The market's commands; the staff's own ones are apart (plan 29, hiring). */
export const marketCommands = {
	/**
	 * Offers for a player: another club's, a free agent or, without a fee, one
	 * of the user's to renew. Sent again, it is the next round. A fee that
	 * reaches the clause pays it, and nothing more.
	 */
	"market.offer": marketTerms.extend({ player: playerId }),
	/** Takes back an offer nobody has answered, which frees its money (D3). */
	"market.withdraw": z.strictObject({ offerId: marketOfferId }),
	/** Answers an offer for a player of the user's (N3). */
	"market.answer": z.discriminatedUnion("answer", [
		z.strictObject({ offerId: marketOfferId, answer: z.literal("reject") }),
		z.strictObject({ offerId: marketOfferId, answer: z.literal("sell") }),
		z.strictObject({
			offerId: marketOfferId,
			answer: z.literal("negotiate"),
			fee: contractMoney,
		}),
	]),
	/**
	 * Answers what a player of the user's asks. Only a request to leave is met
	 * by saying so, which puts him up for sale: one to renew is met by renewing
	 * him, and one to play more, by making him a starter.
	 */
	"market.answerRequest": z.strictObject({
		player: playerId,
		answer: z.enum(["accept", "reject"]),
	}),
	/** Puts one of the user's players up for sale, or takes him off it (D4). */
	"market.setListed": z.strictObject({
		player: playerId,
		listed: z.boolean(),
	}),
	/**
	 * Ends the contract of one of the user's players inside a window, for this
	 * season's wage (D5). The staff's is `staff.release`.
	 */
	"contract.release": z.strictObject({ player: playerId }),
	/**
	 * Offers for a member of the staff: someone free, one of another club, whose
	 * clause it pays, or one of the user's to renew. Hiring says the `post`;
	 * renewing never does, as it is for the one they hold.
	 */
	"staff.offer": marketTerms.omit({ fee: true }).extend({
		staff: staffId,
		post: staffPost.exactOptional(),
	}),
	/**
	 * Replaces the general instructions of the director, there now or to come
	 * (P5): those of every operation without its own.
	 */
	"market.instruct": directorLimits,
	/**
	 * Hands an operation to the director (plan 30, D3): they make every round
	 * they can within their instructions. Sent again after they stop, they go on
	 * from there; talks of the user's are never theirs. `instructions` are for
	 * this operation until its talks close; without them it keeps the ones it has.
	 */
	"market.delegate": z.union([
		playerContract.extend(ownInstructions),
		staffContract.extend(ownInstructions),
	]),
	/** Sacks one of the user's staff for this season's wage (plan 29, E1). */
	"staff.release": z.strictObject({ staff: staffId }),
};
