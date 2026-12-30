import {
	type DirectorAtWork,
	type DirectorLimits,
	type DirectorRefusal,
	MAX_CONTRACT_MONEY,
	type MarketNegotiation,
	type MarketTerms,
	type marketCommands,
	type PayloadOf,
} from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import { limitsLeft } from "../finance/limits";
import {
	conceded,
	concessionOf,
	FREE_AGENT_CONCESSION,
} from "../market/director";
import { max, min } from "../math/int";
import type { Emitted, Outcome } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { Career, CareerState } from "./career";
import {
	directorOf,
	draftFor,
	limitsFor,
	overLimits,
	personIn,
	type Target,
	yearsFor,
} from "./director-view";
import { answered, answeredBack, clubSigning } from "./market-answers";
import { askedTerms, asksToday } from "./market-asks";
import { inMarket } from "./market-commands";
import { inTurn, type MarketStep, onItsDay } from "./market-deals";
import { leagueOf, type MarketState } from "./market-people";
import { type MarketOutcome, sendOffer } from "./negotiation";
import { offerStaffFrom } from "./staff-market";
import { talksIn } from "./talks";
import { dayOf } from "./waiting";

// The sporting director negotiates for the user (plan 30, D1 to D3; #1621):
// the offers, rounds and limits of any club, without knowing more than the user
// would. They start from the least there is, hear what is asked for and give a
// little over it, less the better they are, never past an instruction.

const refuse = (reason: DirectorRefusal) => reject("wrong-action", { reason });

const idOf = (target: Target): string =>
	"player" in target ? target.player : target.staff;

/** The least they can be offered. */
const leastFor = (state: MarketState, target: Target) =>
	"staff" in target
		? 0
		: leagueFinances(leagueOf(state, state.career.team)).minimumSalary;

/** The most that the club's limits leave for the `part` of `terms` asked for. */
function roomFor(
	state: MarketState,
	target: Target,
	terms: MarketTerms,
	part: "fee" | "salary",
) {
	const draft = draftFor(state, target, terms);
	const club = draft.ok && clubSigning(state, draft.offer, draft.contract);
	if (!club) return 0;
	const { transfers, wages, leagueWages = wages } = limitsLeft(club);
	return part === "fee"
		? draft.offer.fee + transfers
		: draft.offer.salary + min(wages, leagueWages);
}

/**
 * What is asked for to go on with `offer`. Taking back an offer to a free agent
 * leaves none in sight, but they said what they wanted before they liked it.
 */
function reopened(
	state: MarketState,
	target: Target,
	offer: MarketNegotiation,
): MarketNegotiation {
	if (offer.asks || offer.kind !== "sign") return offer;
	const by = "player" in offer ? ("player" as const) : ("staff" as const);
	const asks = { by, amount: offer.salary };
	return { ...offer, salary: leastFor(state, target), asks };
}

/**
 * The next round after `offer`: what is asked for and, if it fits, a little
 * more. `null` if there is no figure to reach.
 */
function nextTerms(
	state: MarketState,
	target: Target,
	offer: MarketNegotiation,
	{ level, limits }: DirectorAtWork,
): MarketTerms | null {
	const asks = asksToday(state, offer);
	if (!asks) return null;
	const terms = askedTerms(state, offer);
	const part = asks.by === "club" ? "fee" : "salary";
	const { maxFee, maxSalary } = limits;
	const most = (part === "fee" ? maxFee : maxSalary) ?? MAX_CONTRACT_MONEY;
	const concession =
		offer.kind === "sign" ? FREE_AGENT_CONCESSION : concessionOf(level);
	const wanted = min(
		min(conceded(asks.amount, concession), most),
		MAX_CONTRACT_MONEY,
	);
	const room = roomFor(state, target, { ...terms, [part]: wanted }, part);
	return { ...terms, [part]: max(asks.amount, min(wanted, room)) };
}

/** One round, if the instructions and the rules allow it. */
function propose(
	state: MarketState,
	target: Target,
	terms: MarketTerms,
	director: DirectorAtWork,
): MarketOutcome {
	const draft = draftFor(state, target, terms);
	if (!draft.ok) return draft;
	const over = overLimits(draft.offer, director.limits);
	if (over) return refuse(over);
	const from = state.career.team;
	return "player" in target
		? sendOffer(state, { ...target, ...terms, from, director })
		: offerStaffFrom(state, { ...target, ...terms, from, director });
}

/** Every round they can make, from `first`; a limit in the way ends them. */
function negotiate(
	start: MarketState,
	target: Target,
	first: MarketTerms,
	director: DirectorAtWork,
): MarketOutcome {
	const facts: Emitted[] = [];
	let state = start;
	let terms: MarketTerms | null = first;
	while (terms) {
		const sent = propose(state, target, terms, director);
		if (!sent.ok && !facts.length) return sent;
		if (!sent.ok) break;
		facts.push(...sent.facts);
		state = { ...state, career: sent.career };
		const { previous } = talksIn(state, state.career.team, idOf(target));
		terms = previous ? nextTerms(state, target, previous, director) : null;
	}
	return { ok: true, career: state.career, facts };
}

/** Whether the director can go on with `offer`, which has to be theirs (D3). */
const isTheirs = ({ status, director }: MarketNegotiation) =>
	status === "over" || (status === "open" && director !== undefined);

/**
 * The `market.delegate` command: the director opens the talks or goes on with
 * theirs. What the instructions or the rules forbid beforehand spends no round.
 */
export const delegateOffer = inMarket(
	(
		state,
		{
			instructions,
			...target
		}: PayloadOf<typeof marketCommands, "market.delegate">,
	): MarketOutcome => {
		const { career } = state;
		const found = directorOf(state);
		if (!found) return refuse("noDirector");
		if (idOf(target) === found.person) return refuse("ownContract");
		const { previous } = talksIn(state, career.team, idOf(target));
		if (previous && !isTheirs(previous)) return refuse("alreadyStarted");
		const given = instructions && { limits: instructions, own: true as const };
		const director = { ...found, ...(given ?? limitsFor(career, previous)) };
		const { limits } = director;
		const years = yearsFor(state, target, limits);
		if (years === null) return refuse("years");
		const { team } = personIn(state, target);
		const goesOn = previous?.status === "open" && previous.to === team;
		// Whoever has changed club since is a new offer.
		const terms = goesOn
			? nextTerms(
					state,
					target,
					reopened(state, target, { ...previous, years }),
					director,
				)
			: { fee: 0, salary: leastFor(state, target), years };
		return terms
			? negotiate(state, target, terms, director)
			: refuse("noFigure");
	},
);

/**
 * Takes back what the director has a free agent thinking about outside the new
 * general instructions (D1), unless it has its own. The user's own offers stay,
 * and so do the director's if they leave the post: the club made them, and they
 * were within what it allowed.
 */
function takeBack(career: Career, day: number): MarketStep {
	const { team } = career;
	const step = inTurn(career, career.market.negotiations, (now, offer) => {
		const waits =
			offer.from === team && offer.status === "interested" && offer.director;
		const limit = waits
			? overLimits(offer, limitsFor(now, offer).limits)
			: null;
		return limit
			? {
					career: answeredBack(now, offer),
					facts: [answered(offer, "club", "withdrawn", { limit })],
				}
			: { career: now, facts: [] };
	});
	return onItsDay(step, day);
}

/**
 * The `market.instruct` command: what the director can agree from now on in any
 * operation without its own instructions.
 */
export function instructDirector(
	state: CareerState,
	limits: DirectorLimits,
): Outcome<CareerState> {
	const { career } = state;
	if (!career) return reject("wrong-action");
	const { maxSalary, years, maxFee } = career.directorLimits ?? {};
	if (
		limits.maxSalary === maxSalary &&
		limits.years === years &&
		limits.maxFee === maxFee
	)
		return reject("no-change");
	const step = takeBack(
		{ ...career, directorLimits: limits },
		dayOf(career.season),
	);
	return {
		ok: true,
		state: { ...state, career: step.career },
		facts: [{ type: "market.instructed", limits }, ...step.facts],
	};
}
