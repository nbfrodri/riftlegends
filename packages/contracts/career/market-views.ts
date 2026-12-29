import { z } from "zod";
import { coreErrorSchema } from "../errors";
import { contractMoney, money } from "../finance";
import { playerId, staffId } from "../ids";
import {
	DECISION_FACTORS,
	PLAYER_PERSONALITY_IDS,
} from "../player-personalities";
import { staffPost } from "../staff";
import { directorWork } from "./director";
import { careerFinances } from "./finances";
import {
	contractWith,
	MAX_CONTRACT_YEARS,
	MAX_ROUNDS,
	marketCommands,
	marketOfferId,
	marketTerms,
	offerAsk,
	offerKind,
	openRequest,
} from "./market";
import { competitionId, teamId } from "./schemas";

// What the market's queries answer (plan 17, market screen, Q3 to Q7; #1881).
// No view has a field with anybody's exact value, not even of the user's own
// people: only the range their analyst gives (plan 30, R5). The clause of a
// contract is exact by the user's decision, although whoever knows its formula
// can work out the value of an estimated one.

/** Both ends in whole dollars; the real figure is always inside. */
const moneyRange = z
	.strictObject({ min: money, max: money })
	.refine(({ min, max }) => min <= max);
export type MoneyRange = z.infer<typeof moneyRange>;

/** What a club has left; its unanswered offers already hold theirs (D3). */
export const clubLimits = z.strictObject({
	transfers: z.int(),
	/** Up to the board's cap; negative above it (P6). */
	wages: z.int(),
	/** Up to the league's cap, `null` in a league without one. */
	leagueWages: z.int().nullable(),
	/** The cap that counts, the one that leaves less of the two. */
	wageLimit: careerFinances.shape.wageLimit,
	roster: z.strictObject({
		/** Signed: those an offer holds a place for are in `reserved`. */
		players: z.int().nonnegative(),
		min: z.int(),
		max: z.int(),
	}),
	/** What its unanswered offers hold, out of what is left. */
	reserved: careerFinances.shape.reserved.extend({
		players: z.int().nonnegative(),
	}),
	/** The least the league lets a player earn. */
	minimumSalary: money,
});
export type ClubLimits = z.infer<typeof clubLimits>;

/** Full seasons in a row in a region that make an import a resident (plan 52, S1). */
export const SEASONS_TO_RESIDE = 4;
const seasonsLeft = z.int().min(1).max(SEASONS_TO_RESIDE);

/** The user's club in the market. Days count from January 1 of the season. */
export const marketOverview = z.strictObject({
	/**
	 * The window of the club's league: the last day it is open, or the next one
	 * it opens, which can be after the season's last day.
	 */
	window: z.discriminatedUnion("status", [
		z.strictObject({ status: z.literal("open"), closes: z.int() }),
		z.strictObject({
			status: z.literal("closed"),
			opens: z.int().nullable(),
		}),
	]),
	/** The international that locks the roster, if any (W3). */
	lockedBy: competitionId.nullable(),
	limits: clubLimits,
	/** Imports among the five starters (D6). */
	imports: z.strictObject({ starters: z.int(), max: z.int() }),
	/** Each of those imports, with the full seasons he lacks (plan 52, #2047). */
	importPlayers: z.array(
		z.strictObject({ player: playerId, handle: z.string(), seasonsLeft }),
	),
	/** Staff posts covered today, excluding those away on a search. */
	posts: z.strictObject({ filled: z.int(), total: z.int() }),
});
export type MarketOverview = z.infer<typeof marketOverview>;

const listed = {
	/** `listed`: his club has him up for sale; never the staff. */
	status: z.enum(["club", "free", "listed"]),
	/** As it was signed; `null` for someone free. */
	contract: z
		.strictObject({
			salary: contractMoney,
			untilSeason: z.int(),
			buyout: contractMoney.nullable(),
			estimated: z.array(z.enum(["salary", "untilSeason", "buyout"])),
		})
		.nullable(),
	value: moneyRange,
};

/**
 * What a player is in the user's league; only an import takes a slot. The
 * years are an estimate of the game: nobody publishes who has a permit.
 */
const residency = z.discriminatedUnion("status", [
	z.strictObject({ status: z.literal("local") }),
	/** `since`: the season it was earned; `null`, before the career. */
	z.strictObject({
		status: z.literal("resident"),
		since: z.int().nullable(),
	}),
	/** Full seasons in a row he still has to play in the region. */
	z.strictObject({
		status: z.literal("import"),
		seasonsLeft,
	}),
]);
export type Residency = z.infer<typeof residency>;

/** Every player of the season, in the order of `content.database`. */
export const marketPlayers = z.array(
	z.strictObject({
		player: playerId,
		...listed,
		/** About what their club asks for them; `null` with nothing to sell. */
		price: moneyRange.nullable(),
		personality: z.enum(PLAYER_PERSONALITY_IDS),
		residency,
	}),
);
export type MarketPlayers = z.infer<typeof marketPlayers>;

/** Every member of the staff; their club has no price, only the buyout. */
export const marketStaff = z.array(
	z.strictObject({ staff: staffId, ...listed }),
);
export type MarketStaff = z.infer<typeof marketStaff>;

/** Why someone is worth what they are; the role changes nothing yet. */
const VALUE_REASONS = [
	"level",
	"age",
	"league",
	"post",
	"titles",
	"awards",
] as const;

/**
 * Who estimates the user's ranges and why someone is worth theirs (plan 30,
 * U6). No figure of money nor who is at a limit: only the range tells that.
 */
export const marketAppraisal = z.strictObject({
	/** The best of the user's analysts and director; `null` with nobody to ask. */
	by: staffId.nullable(),
	/** What raises or lowers the value, from a little (1) to a lot (3). */
	reasons: z.array(
		z.strictObject({
			part: z.enum(VALUE_REASONS),
			effect: z.enum(["up", "down"]),
			weight: z.int().min(1).max(3),
		}),
	),
});
export type MarketAppraisal = z.infer<typeof marketAppraisal>;

/** What a club is for a player, as his decision reads it (plan 17, P2). */
const clubOutlook = z.strictObject({
	/** The mean of its starters. */
	teamLevel: z.int().min(0).max(100),
	/** The most its board asks for; `null` with less than an international. */
	goal: z.enum(["title", "international"]).nullable(),
	/** The best other player of his position there; `null` for the staff. */
	rival: playerId.nullable(),
	/** In his region, where he speaks the language, or neither. */
	place: z.enum(["home", "language", "away"]),
	/** Seasons he has been there, the real ones before the career included. */
	seasons: z.int().nonnegative(),
	/** Those that count for his attachment (#2052). */
	countedSeasons: z.int().nonnegative(),
});
/** How much a factor of his decision counts, in steps: never its points. */
const reason = z.strictObject({
	factor: z.enum(DECISION_FACTORS),
	/** How much he minds it: 2 is twice as much. */
	weight: z.int().min(1).max(2),
	/** From a lot against (-3) to a lot in favour (3). */
	effect: z.int().min(-3).max(3),
});
/** In the order of `DECISION_FACTORS`. */
const reasons = z.array(reason).length(DECISION_FACTORS.length);
/** The same, before he answers: by what the user can see of him. */
const seenReasons = z
	.array(
		reason.extend({
			/** Something in it is only estimated, or the user cannot see it. */
			estimated: z.boolean(),
		}),
	)
	.length(DECISION_FACTORS.length);
const action = z.strictObject({
	/** Why the command would refuse it, whatever its figures: the same error. */
	refusal: coreErrorSchema.nullable(),
});

/**
 * How a player sees the user's club on the terms he has now, with a season
 * more if they end, and what can be done with him (F1 to F3; #1885), or the
 * same of someone of the staff in the post offered (plan 29, U2; #1944), for
 * whom `minutes` is what that post is next to theirs. It counts only what the
 * user can see. Neither the points nor the bar an offer has to
 * reach are here: only the answer to a real offer tells more.
 */
export const marketOutlook = z.strictObject({
	reasons: seenReasons,
	/** The user's club. */
	here: clubOutlook,
	/** His club, the user's or not; `null` for a free agent. */
	now: clubOutlook.nullable(),
	/** The contract he likes by his age. */
	prefers: z.enum(["long", "short"]),
	/**
	 * Whether he takes an import slot in the user's league (D6), or that of the
	 * import he would start instead of; `null` if he takes none.
	 */
	importSlot: z.enum(["takes", "replaces"]).nullable(),
	/** His contract got this season by itself: nobody else has his position. */
	extended: z.literal(true).optional(),
	/** `null` for what does not apply to him (F2). */
	actions: z.strictObject({
		offer: action.nullable(),
		/** To pay exactly his clause. */
		clause: action.nullable(),
		renew: action.nullable(),
		/** Whether another club could buy him now. */
		sell: action
			.extend({
				/**
				 * Taking him off the market breaks what he was promised, which
				 * unsettles him or only costs his trust; absent if it does not.
				 */
				breaks: z.enum(["upsets", "remembers"]).optional(),
			})
			.nullable(),
		release: action.extend({ cost: money }).nullable(),
	}),
});
export type MarketOutlook = z.infer<typeof marketOutlook>;

/**
 * The terms the user's next offer for a player starts from (#1886): what was
 * asked for in the last round or, in the first, what he has now. `null` with no
 * offer to make, whatever its figures.
 */
export const marketOpening = z.strictObject({
	/** With these terms; a fee that reaches his clause makes it a `buyout`. */
	kind: offerKind,
	/** The one it would be. */
	round: z.int().min(1).max(MAX_ROUNDS),
	terms: marketTerms,
	/** The one offered to someone of the staff, or theirs in a renewal. */
	post: staffPost.optional(),
	/** The fewest years the rules allow. */
	minYears: z.int().min(1).max(MAX_CONTRACT_YEARS),
	/** About what someone of his value earns, by the range of it on screen. */
	usualSalary: moneyRange,
});
export type MarketOpening = z.infer<typeof marketOpening>;

/** What the offer would be, sent now. It never says what they would answer. */
export const marketQuote = z.strictObject({
	/** Why the command would refuse it: the same error. */
	refusal: coreErrorSchema.nullable(),
	/** `null` when there is no offer to make, whatever its figures. */
	offer: z
		.strictObject({
			kind: offerKind,
			round: z.int().min(1).max(MAX_ROUNDS),
			/** What it would pay: never more than the clause. */
			fee: contractMoney,
			/** About the clause of the new contract. */
			buyout: moneyRange,
			/** How they would see it. */
			reasons: seenReasons,
			/** Who loses the post offered to someone of the staff. */
			replaces: staffId.nullable(),
			/** What the club would have left once signed; negative if it cannot. */
			limits: clubLimits,
		})
		.nullable(),
});
export type MarketQuote = z.infer<typeof marketQuote>;

const negotiationView = z.strictObject({
	offerId: marketOfferId,
	from: teamId,
	/** Their club: `from` in a renewal, `null` for someone free. */
	to: teamId.nullable(),
	kind: offerKind,
	round: z.int().min(1).max(MAX_ROUNDS),
	...marketTerms.shape,
	/** The figure asked for, as it is today; `null` if none would do. */
	asks: offerAsk.nullable(),
	/**
	 * `your-turn`: the user answers an offer or goes on with theirs. `waiting`:
	 * someone else answers. `agreed` and `closed`: over in this window, though a
	 * `closed` one can have rounds left.
	 */
	status: z.enum(["your-turn", "waiting", "agreed", "closed"]),
	/**
	 * The day it is answered or, in the user's turn, the last one to do so;
	 * `null` if there is no hurry.
	 */
	day: z.int().nullable(),
	/** The last round, if it was not the user's (plan 30, D4). */
	director: directorWork
		.extend({
			/**
			 * Why they do not pay what is asked for: an instruction of today's, or
			 * the club's limits and its league's rules, which the quote tells apart.
			 */
			stopped: z.enum(["maxSalary", "maxFee", "clubLimits"]).nullable(),
		})
		.exactOptional(),
});
/** The offers of the user's club, made and received, in this window. */
export const marketNegotiations = z.array(
	z.union([
		negotiationView.extend({ player: playerId }),
		negotiationView.extend({ staff: staffId, post: staffPost }),
	]),
);
export type MarketNegotiations = z.infer<typeof marketNegotiations>;

/** What he says of an offer, with what weighs in it. */
const opinion = z.strictObject({
	/** `interested`: a free agent who chooses later. */
	answer: z.enum(["accept", "counter", "interested", "reject"]),
	/** The salary he asks for in a `counter`. */
	ask: contractMoney.nullable(),
	reasons,
});

/**
 * What a player says of the offers for him under way and of what he asks for
 * (plan 17, U1 to U4; #1620). As in `market.outlook`, neither the points nor
 * the bar are here; nor how much more the club that offers could pay. The staff
 * only has `own`: nobody asks the user for them, nor do they ask.
 */
export const marketOpinions = z.strictObject({
	/** The offers of other clubs that wait for the user. */
	received: z.array(
		z.strictObject({
			offerId: marketOfferId,
			opinion,
			/** The club that offers. */
			club: clubOutlook,
			/** Whether a no unsettles him (N4); `null` if a clause is paid. */
			upsets: z.boolean().nullable(),
			/**
			 * What asking for more leads to if they pay it: he goes, he goes if they
			 * also pay the salary he asks for, he says no because he could not ask
			 * for it any more, or he says no anyway. `null` if no more can be asked.
			 */
			raise: z.enum(["sells", "ifPaid", "lastRound", "refuses"]).nullable(),
			sale: action.extend({
				/** What the user's club would have left without him. */
				limits: clubLimits,
			}),
		}),
	),
	/**
	 * The user's last offer in this window, until it is signed. Without an
	 * opinion, his club said no and nobody asked him.
	 */
	own: z
		.strictObject({
			offerId: marketOfferId,
			opinion: opinion.nullable(),
			/**
			 * What giving the figure asked for leads to: he signs, a free agent
			 * chooses on the next market day, or his club agrees and he is asked.
			 */
			met: z.enum(["signs", "chooses", "asksHim"]).nullable(),
		})
		.nullable(),
	/** What he asks for, with how he sees his club. */
	request: openRequest
		.pick({ kind: true, until: true })
		.extend({
			missedSeason: z.literal(true).optional(),
			ignoredAmbition: z.literal(true).optional(),
			/** Why nothing can be answered now, such as a day half played. */
			refusal: coreErrorSchema.nullable(),
			/** Whether a no unsettles him. */
			upsets: z.boolean(),
			reasons,
		})
		.nullable(),
});
export type MarketOpinions = z.infer<typeof marketOpinions>;

const person = z.union([
	z.strictObject({ player: playerId }),
	z.strictObject({ staff: staffId }),
]);

export const marketQueries = {
	/** The market's header: the window and what the user's club has left. */
	"market.overview": z.strictObject({}),
	/** State, contract and value of every player. */
	"market.players": z.strictObject({}),
	/** The same of the staff (plan 29, hiring). */
	"market.staff": z.strictObject({}),
	/** Who estimates the value of somebody, and why it is that. */
	"market.appraisal": person,
	/** How they see the user's club, and what can be done with them. */
	"market.outlook": contractWith,
	/** What they say of the offers for them, and why a player asks for something. */
	"market.opinions": person,
	/** What the form of an offer for them opens on. */
	"market.opening": contractWith,
	/** What `market.offer` or `staff.offer` would do with this payload. */
	"market.quote": z.union([
		marketCommands["market.offer"],
		marketCommands["staff.offer"],
	]),
	"market.negotiations": z.strictObject({}),
	/** The user's sporting director and their instructions (plan 30, U4). */
	"market.director": z.strictObject({}),
};
