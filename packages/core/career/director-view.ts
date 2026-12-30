import {
	type ContractWith,
	type DirectorAtWork,
	type DirectorLimit,
	type DirectorLimits,
	type DirectorWork,
	MAX_CONTRACT_YEARS,
	type MarketDirector,
	type MarketNegotiation,
	type MarketTerms,
} from "@rift-legends/contracts";
import { concessionOf, FREE_AGENT_CONCESSION } from "../market/director";
import { max } from "../math/int";
import { positionLevel } from "../staff/level";
import type { Career, CareerState } from "./career";
import { clubMarket } from "./market-appraisal";
import { askedTerms } from "./market-asks";
import { FIRST_YEARS, fewestYears } from "./market-opening";
import { contractOf, type MarketState, playerIn } from "./market-people";
import { draftOffer } from "./negotiation";
import { advisingPositions, teamPositions } from "./staff";
import { draftStaffOffer } from "./staff-market";
import { offeredPost, staffContractOf, staffIn } from "./staff-people";

// The user's sporting director and what they do in a negotiation, as the views
// tell it (plan 30, D3 and D4; #1621). How they negotiate is in
// `market-director.ts`.

/** Whom an operation of the director is with, as the command says it. */
export type Target = ContractWith;

/**
 * What the director can agree in `offer` today: its own instructions while its
 * talks go on and, without them, the general ones.
 */
export function limitsFor(
	{ directorLimits = {} }: Career,
	offer?: MarketNegotiation,
): Pick<DirectorAtWork, "limits" | "own"> {
	const { director, status, asks } = offer ?? {};
	const goesOn = status === "interested" || (status === "open" && asks);
	return goesOn && director?.own
		? { limits: director.limits, own: true }
		: { limits: directorLimits };
}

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
	const { career } = market;
	const found = directorOf(market);
	return {
		director: found && {
			...found,
			concession: concessionOf(found.level),
			freeConcession: FREE_AGENT_CONCESSION,
		},
		away: !found && !!teamPositions(career, career.team).sportingDirector,
		limits: career.directorLimits ?? {},
	};
}

/** Where they are today and their contract. */
export const personIn = (state: MarketState, target: Target) =>
	"staff" in target
		? {
				team: staffIn(state, target.staff)?.team ?? null,
				contract: staffContractOf(state, target.staff),
			}
		: {
				team: playerIn(state, target.player)?.team ?? null,
				contract: contractOf(state, target.player),
			};

/**
 * The years of the next round: exactly those of the instructions and, without
 * them, two or the fewest there can be. `null` if the rules ask for more.
 */
export function yearsFor(
	state: MarketState,
	target: Target,
	limits: DirectorLimits,
) {
	const person = personIn(state, target);
	const fewest =
		fewestYears(state, person, person.contract) ?? MAX_CONTRACT_YEARS;
	const { years = max(fewest, FIRST_YEARS) } = limits;
	return years < fewest ? null : years;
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

/** The instruction these terms break, if any (D1). */
export function overLimits(
	{ fee, salary, years }: MarketTerms,
	limits: DirectorLimits,
): DirectorLimit | null {
	const { maxFee, maxSalary } = limits;
	if (maxFee !== undefined && fee > maxFee) return "maxFee";
	if (maxSalary !== undefined && salary > maxSalary) return "maxSalary";
	return limits.years !== undefined && years !== limits.years ? "years" : null;
}

/**
 * The director in a round of the user's club, what stopped them and, once
 * signed, what they kept.
 */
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
	stopped: DirectorWork["stopped"] = null,
): { readonly director?: DirectorWork } {
	if (!director) return {};
	// Whether its instructions still hold is for `limitsFor` to say.
	const { own: _, ...worked } = director;
	const { maxSalary, maxFee } = director.limits;
	const isPaid = kind === "transfer" || kind === "buyout";
	const saved = {
		salary: maxSalary === undefined ? null : maxSalary - salary,
		fee: maxFee === undefined || !isPaid ? null : maxFee - fee,
	};
	return {
		director: { ...worked, saved: isSigned ? saved : null, stopped },
	};
}

/** What keeps the director from giving what is asked for in `offer`. */
export function stoppedBy(
	state: MarketState,
	offer: MarketNegotiation,
): DirectorWork["stopped"] {
	const { career } = state;
	const target: Target =
		"player" in offer
			? { player: offer.player }
			: {
					staff: offer.staff,
					...(offer.kind !== "renew" && { post: offeredPost(career, offer) }),
				};
	const { limits } = limitsFor(career, offer);
	const years = yearsFor(state, target, limits);
	if (years === null) return "years";
	const terms = askedTerms(state, { ...offer, years });
	const over = overLimits(terms, limits);
	if (over) return over;
	const draft = draftFor(state, target, terms);
	return draft.ok && draft.refusal ? "clubLimits" : null;
}
