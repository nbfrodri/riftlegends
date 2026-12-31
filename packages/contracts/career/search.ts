import { z } from "zod";
import type { FactOf } from "../facts";
import { contractMoney } from "../finance";
import { playerId, staffId } from "../ids";
import { ROLES } from "../roles";
import { moneyRange } from "./market-views";

const limits = z.strictObject({
	transfers: contractMoney,
	wages: contractMoney,
	maxAge: z.int().nonnegative(),
	minLevel: z.int().min(0).max(100),
});
const need = limits.extend({
	role: z.enum(ROLES),
	profile: z.enum(["winNow", "youth", "saver"]),
});
export type PlayerNeed = z.infer<typeof need>;

export const searchCommands = {
	"search.start": z.strictObject({ person: staffId, need }),
	"search.cancel": z.strictObject({ person: staffId }),
};

export const SEARCH_REASONS = [
	"vacancy",
	"upgrade",
	"free",
	"expiring",
	"listed",
	"cheaper",
	"young",
	"benched",
	"home",
] as const;
const candidate = z.strictObject({
	player: playerId,
	interest: z.enum(["willing", "persuadable", "difficult"]),
	reasons: z
		.array(z.strictObject({ kind: z.enum(SEARCH_REASONS), value: z.int() }))
		.min(1)
		.max(3),
});
const nobody = z.strictObject({
	limit: z.union([
		z.enum(["squadFull", "importSlots", "noMatch"]),
		limits.partial().refine((change) => Object.keys(change).length > 0),
	]),
});
const listOf = <Candidate extends z.ZodType>(own: Candidate) =>
	z.strictObject({ candidates: z.array(own).min(1).max(5) });
const report = z.union([listOf(candidate), nobody]);
const closed = z.enum([
	"cancelled",
	"leftClub",
	"changedPost",
	"changedClub",
	"seasonEnded",
]);
const order = searchCommands["search.start"].extend({
	day: z.int(),
	until: z.int(),
});
export const searchFacts = {
	"search.started": order.shape,
	"search.finished": {
		person: staffId,
		found: z.union([report, z.strictObject({ closed })]),
	},
};
export type SearchFact = FactOf<typeof searchFacts>;

export const SEARCH_HISTORY = 5;
export const validSearchDays = ({ day, until }: z.infer<typeof order>) =>
	until - day >= 5 && until - day <= 14;

export const savedSearches = z.strictObject({
	running: z
		.array(order.refine(validSearchDays))
		.max(5)
		.refine(
			(orders) => new Set(orders.map((s) => s.person)).size === orders.length,
		),
	lists: z
		.array(
			order.extend({ year: z.int(), found: report }).refine(validSearchDays),
		)
		.max(SEARCH_HISTORY),
});
export type SavedSearches = z.infer<typeof savedSearches>;

/** What a list says today of someone in it, which is not saved. */
const candidateNow = candidate.extend({
	/** What someone of his value earns a year; `null` if he plays no more. */
	salary: moneyRange.nullable(),
	/** Whether some club has signed him since. */
	signed: z.boolean(),
	/** Whether the user could buy today but his club's league is closed. */
	clubClosed: z.boolean(),
});

const confidence = z.enum(["unsure", "fairlySure", "sure"]);

export const marketSearches = savedSearches.extend({
	lists: z.array(
		order.extend({
			year: z.int(),
			found: z.union([listOf(candidateNow), nobody]),
			/** How sure of it who made it is; `null` once they have left. */
			confidence: confidence.nullable(),
		}),
	),
	available: z.array(
		z.strictObject({
			person: staffId,
			days: z.int().min(5).max(14),
			/** The season day they would be back. */
			until: z.int(),
			/** Whether the season still goes on by then; if not, nobody can go. */
			inTime: z.boolean(),
			confidence,
		}),
	),
});
export type MarketSearches = z.infer<typeof marketSearches>;
