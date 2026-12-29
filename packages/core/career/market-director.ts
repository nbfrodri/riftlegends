import {
	type DirectorAtWork,
	type DirectorLimits,
	type DirectorRefusal,
	MAX_CONTRACT_MONEY,
	MAX_CONTRACT_YEARS,
	type MarketNegotiation,
	type MarketTerms,
} from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import { limitsLeft } from "../finance/limits";
import { conceded } from "../market/director";
import { max, min } from "../math/int";
import type { Emitted, Outcome } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { CareerState } from "./career";
import { directorOf, draftFor, overLimits, type Target } from "./director-view";
import { clubSigning } from "./market-answers";
import { askedTerms, asksToday } from "./market-asks";
import { inMarket } from "./market-commands";
import { FIRST_YEARS, fewestYears } from "./market-opening";
import {
	contractOf,
	leagueOf,
	type MarketState,
	playerIn,
} from "./market-people";
import { type MarketOutcome, sendOffer, talksIn } from "./negotiation";
import { offerStaffFrom } from "./staff-market";
import { staffContractOf, staffIn } from "./staff-people";

// The sporting director negotiates for the user (plan 30, D1 to D3; #1621):
// the offers, rounds and limits of any club, without knowing more than the user
// would. They start from the least there is, hear what is asked for and give a
// little over it, less the better they are, never past an instruction.

const refuse = (reason: DirectorRefusal) => reject("wrong-action", { reason });

const idOf = (target: Target): string =>
	"player" in target ? target.player : target.staff;

/** Where they are today, their contract and the least they can be offered. */
function personIn(state: MarketState, target: Target) {
	if ("staff" in target)
		return {
			team: staffIn(state, target.staff)?.team ?? null,
			contract: staffContractOf(state, target.staff),
			least: 0,
		};
	const league = leagueOf(state, state.career.team);
	return {
		team: playerIn(state, target.player)?.team ?? null,
		contract: contractOf(state, target.player),
		least: leagueFinances(league).minimumSalary,
	};
}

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
	const wanted = min(
		min(conceded(asks.amount, level), most),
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
	(state, target: Target): MarketOutcome => {
		const { career } = state;
		const found = directorOf(state);
		if (!found) return refuse("noDirector");
		if (idOf(target) === found.person) return refuse("ownContract");
		const { previous } = talksIn(state, career.team, idOf(target));
		if (previous && !isTheirs(previous)) return refuse("alreadyStarted");
		const { directorLimits: limits = {} } = career;
		const director = { ...found, limits };
		const person = personIn(state, target);
		const fewest =
			fewestYears(state, person, person.contract) ?? MAX_CONTRACT_YEARS;
		const { years = max(fewest, FIRST_YEARS) } = limits;
		if (years < fewest) return refuse("years");
		// Whoever has changed club since is a new offer.
		if (previous?.status !== "open" || previous.to !== person.team)
			return negotiate(
				state,
				target,
				{ fee: 0, salary: person.least, years },
				director,
			);
		const terms = nextTerms(state, target, previous, director);
		return terms
			? negotiate(state, target, { ...terms, years }, director)
			: refuse("noFigure");
	},
);

/** The `market.instruct` command: what the director can agree from now on. */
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
	return {
		ok: true,
		state: { ...state, career: { ...career, directorLimits: limits } },
		facts: [{ type: "market.instructed", limits }],
	};
}
