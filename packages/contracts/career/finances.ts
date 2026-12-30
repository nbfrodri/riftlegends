import { z } from "zod";
import { defineFacts, type FactOf } from "../facts";
import { money, savedContracts } from "../finance";
import { playerId, staffId } from "../ids";
import { situation } from "./dilemmas";
import { dilemmaId, teamId } from "./schemas";

// The money of a career (plan 30, #1612): what the board of every club sets
// each preseason, what is spent and the answer to «Pedir más». All of it in
// whole dollars. Wages have no facts: they follow from the contracts (H2).

const fixedShare = z.int().min(0).max(10_000);

/**
 * How the club's fans moved in the preseason, against the season before
 * (plan 30, fans and prestige). What they bring in is `income.parts.fans`, so
 * that minus the parts is what they brought in then.
 */
export const clubFans = z.strictObject({
	/** The club's place in its league by its fans, from 1: its prestige. */
	place: z.int().min(1),
	previousPlace: z.int().min(1),
	/** In dollars. They add up to the change. */
	parts: z.strictObject({
		/**
		 * Its final place against the one its fans expect. To a champion with more
		 * than those, it takes no more than the rest of the year gave (#2059).
		 */
		result: z.int(),
		titles: money,
		/** What its rivals won, shared out: zero or negative. */
		rivals: z.int().nonpositive(),
		squad: z.int(),
		/** What the yearly cap, the bounds and the fixed total take or give. */
		balance: z.int(),
	}),
});
export type ClubFans = z.infer<typeof clubFans>;

/** The board's two limits for a season. The parts of each add up to it. */
export const clubBudget = z.strictObject({
	income: z.strictObject({
		value: money,
		parts: z.strictObject({
			distribution: money,
			sponsorship: money,
			prizes: money,
			fans: money,
		}),
	}),
	transferBudget: z.strictObject({
		value: money,
		parts: z.strictObject({
			base: money,
			/** What the missed objectives took: zero or negative. */
			objectives: z.int().nonpositive(),
			/** Half of what was left last season, up to a yearly budget. */
			carryover: money,
		}),
	}),
	wageCap: z.strictObject({
		value: money,
		parts: z.strictObject({ base: money, leagueMinimum: money }),
	}),
	/** Absent until the club's fans move for the first time. */
	fans: clubFans.exactOptional(),
});
export type ClubBudget = z.infer<typeof clubBudget>;

const requestResolved = {
	team: teamId,
	asked: money,
	granted: money,
	/** What the board gave more weight: both, or the one that fell short. */
	reason: z.enum(["trusted", "reputation", "trust"]),
	/** What the answer was worked out from, from 0 to 10,000. */
	reputation: fixedShare,
	trust: fixedShare,
};
export const budgetRequest = z.strictObject(requestResolved);
export type BudgetRequest = z.infer<typeof budgetRequest>;

/** What a decision gives or takes of one of the two limits (plan 55, B4). */
const adjustment = {
	kind: z.enum(["transfers", "wageCap"]),
	amount: z.int(),
	dilemma: dilemmaId,
};

/** The same, with the season it counts in: the one in play or the next one. */
export const seasonAdjustment = z.strictObject({
	season: z.int(),
	...adjustment,
	/**
	 * The last season day it counts: then another line with the same decision
	 * gives it back (plan 55, D5).
	 */
	until: z.int().exactOptional(),
});

const moveKind = z.enum(["transfer", "buyout", "sale", "release"]);

const financeCatalog = {
	/**
	 * The preseason budgets of every club, the user's and the AI's, in one fact:
	 * what each carries over depends on all its earlier seasons.
	 */
	"finance.budgetSet": {
		season: z.int(),
		clubs: z.array(clubBudget.extend({ team: teamId })).min(1),
		/**
		 * What the decisions of last season left for this one, on top of the
		 * budgets: it is applied here, once (plan 55, B4).
		 */
		adjusted: z
			.array(z.strictObject({ team: teamId, ...adjustment }))
			.min(1)
			.exactOptional(),
	},
	/** A decision moves a limit of the club, whoever manages it (plan 55, K6). */
	"finance.adjusted": { team: teamId, ...seasonAdjustment.shape },
	/** Money of a club that moved: only a sale brings it in. */
	"finance.moved": {
		team: teamId,
		kind: moveKind,
		amount: money,
		player: playerId.exactOptional(),
		staff: staffId.exactOptional(),
		/** The other club. A release has none. */
		counterpart: teamId.exactOptional(),
	},
	/** The board's answer to the user, once per season (A1, A3). */
	"finance.requestResolved": requestResolved,
};
export type FinanceFact = FactOf<typeof financeCatalog>;

export const financeFacts = {
	schema: defineFacts(financeCatalog)
		.schema.refine(
			(fact) =>
				fact.type !== "finance.moved" ||
				(fact.player === undefined) !== (fact.staff === undefined),
			{ error: "money moves for one player or one staff member" },
		)
		.refine(
			(fact) =>
				fact.type !== "finance.moved" ||
				(fact.counterpart === undefined) === (fact.kind === "release"),
			{ error: "only a release has no other club" },
		)
		.refine(
			(fact) =>
				fact.type !== "finance.requestResolved" || fact.granted <= fact.asked,
			{ error: "the board never gives more than asked" },
		),
};

/**
 * What `career.finances` answers: the user's club in the season in play. The
 * parts of each limit add up to it with what `adjusted` gives it this season.
 */
export const careerFinances = z.strictObject({
	season: z.int(),
	team: teamId,
	income: clubBudget.shape.income,
	transferBudget: z.strictObject({
		value: money,
		parts: clubBudget.shape.transferBudget.shape.parts.extend({
			/** What the board added when asked for more. */
			granted: money,
		}),
	}),
	wageCap: clubBudget.shape.wageCap,
	/** What decisions give or take, this season and the next one, if any. */
	adjusted: z
		.array(
			seasonAdjustment.extend({
				/** The situation of the decision, which names it. */
				situation: situation.exactOptional(),
			}),
		)
		.min(1)
		.exactOptional(),
	/** What its contracts in force cost this season: finished ones do not count. */
	wages: z.strictObject({
		value: money,
		parts: z.strictObject({ players: money, staff: money }),
	}),
	/** The contracts those wages add up. */
	contracts: savedContracts,
	/** The season's money by kind: only a sale brings it in. */
	moved: z.record(moveKind, money),
	/** What the offers nobody has answered hold (plan 17, D3). */
	reserved: z.strictObject({ transfers: money, wages: money }),
	/** What it can still commit; wages below zero are over the cap (P6). */
	left: z.strictObject({ transfers: z.int(), wages: z.int() }),
	/** The league's own cap, without the academy; `null` in one without it. */
	leagueCap: z
		.strictObject({ value: money, estimated: z.boolean(), left: z.int() })
		.nullable(),
	/** The cap that counts: of the board's and the league's, the one that leaves less. */
	wageLimit: z.strictObject({
		by: z.enum(["board", "league"]),
		cap: money,
		left: z.int(),
	}),
	/** This season's request, which may have been made at an earlier club. */
	request: budgetRequest.nullable(),
	/** What asking for more would ask for; `null` when it cannot be done now. */
	canAsk: money.nullable(),
});
export type CareerFinances = z.infer<typeof careerFinances>;
