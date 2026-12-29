import type {
	DirectorAtWork,
	DirectorLimits,
	DirectorWork,
	MarketDirector,
	MarketNegotiation,
	MarketTerms,
	marketCommands,
	PayloadOf,
} from "@rift-legends/contracts";
import { concessionOf } from "../market/director";
import { positionLevel } from "../staff/level";
import type { CareerState } from "./career";
import { clubMarket } from "./market-appraisal";
import { askedTerms } from "./market-asks";
import type { MarketState } from "./market-people";
import { draftOffer } from "./negotiation";
import { advisingPositions } from "./staff";
import { draftStaffOffer } from "./staff-market";
import { offeredPost, staffIn } from "./staff-people";

// The user's sporting director and what they do in a negotiation, as the views
// tell it (plan 30, D3 and D4; #1621). How they negotiate is in
// `market-director.ts`.

/** Whom an operation of the director is with, as the command says it. */
export type Target = PayloadOf<typeof marketCommands, "market.delegate">;

/** The user's director today; nobody while they are away on a search. */
export function directorOf(state: MarketState) {
	const { career } = state;
	const { sportingDirector } = advisingPositions(career, career.team);
	const member = sportingDirector && staffIn(state, sportingDirector);
	if (!member || member.team !== career.team) return null;
	const level = positionLevel(member.attributes, "sportingDirector");
	return { person: member.id, level };
}

/** The `market.director` query: who negotiates for the user, within what. */
export function marketDirector(state: CareerState): MarketDirector | null {
	const market = clubMarket(state);
	if (!market) return null;
	const found = directorOf(market);
	return {
		director: found && { ...found, concession: concessionOf(found.level) },
		limits: market.career.directorLimits ?? {},
	};
}

/** What the user's club would offer on these terms, or why it cannot. */
export function draftFor(
	state: MarketState,
	target: Target,
	terms: MarketTerms,
) {
	const from = state.career.team;
	return "player" in target
		? draftOffer(state, { ...target, ...terms, from })
		: draftStaffOffer(state, { ...target, ...terms, from });
}

/** The instruction these figures break, if any (D1). */
export function overLimits(
	{ fee, salary }: Pick<MarketTerms, "fee" | "salary">,
	{ maxFee, maxSalary }: DirectorLimits,
) {
	if (maxFee !== undefined && fee > maxFee) return "maxFee";
	if (maxSalary !== undefined && salary > maxSalary) return "maxSalary";
	return null;
}

/** The director in a round of the user's club and, once signed, what they kept. */
export function directorIn(
	{
		kind,
		fee,
		salary,
		director,
	}: Pick<MarketNegotiation, "kind" | "fee" | "salary"> & {
		readonly director?: DirectorAtWork;
	},
	isSigned: boolean,
): { readonly director?: DirectorWork } {
	if (!director) return {};
	const { maxSalary, maxFee } = director.limits;
	const isPaid = kind === "transfer" || kind === "buyout";
	const saved = {
		salary: maxSalary === undefined ? null : maxSalary - salary,
		fee: maxFee === undefined || !isPaid ? null : maxFee - fee,
	};
	return { director: { ...director, saved: isSigned ? saved : null } };
}

/** What keeps the director from giving what is asked for in `offer`. */
export function stoppedBy(state: MarketState, offer: MarketNegotiation) {
	const { career } = state;
	const target: Target =
		"player" in offer
			? { player: offer.player }
			: {
					staff: offer.staff,
					...(offer.kind !== "renew" && { post: offeredPost(career, offer) }),
				};
	const terms = askedTerms(state, offer);
	const over = overLimits(terms, career.directorLimits ?? {});
	if (over) return over;
	const draft = draftFor(state, target, terms);
	return draft.ok && draft.refusal ? "clubLimits" : null;
}
