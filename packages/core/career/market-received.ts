import {
	MAX_ROUNDS,
	type MarketNegotiation,
	type PlayerContract,
} from "@rift-legends/contracts";
import { limitsLeft } from "../finance/limits";
import { max, min } from "../math/int";
import type { Emitted } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { Career } from "./career";
import {
	answered,
	askPlayer,
	clubWithout,
	decide,
	keepNegotiation,
	limitRefusal,
	type Rejected,
	termsOf,
} from "./market-answers";
import { canTrade } from "./market-calendar";
import { lossRefusal } from "./market-cover";
import type { MarketStep, PlayerNegotiation } from "./market-deals";
import { departureRefusal } from "./market-imports";
import {
	contractFor,
	isUsers,
	type MarketPlayer,
	type MarketState,
	playerIn,
} from "./market-people";
import { reasonsFor } from "./market-pursuit";
import { askUser, type MarketOutcome, madeFact } from "./negotiation";

// The user's answer to an offer for one of their players (plan 17, N2 to N4;
// #1617), and what the AI club that made it does next.

export type Reply =
	| { readonly answer: "reject" }
	| { readonly answer: "sell" }
	| { readonly answer: "negotiate"; readonly fee: number };

export const isPlayers = (
	offer: MarketNegotiation | undefined,
): offer is PlayerNegotiation => offer !== undefined && "player" in offer;

/** The next round of the club that wants him, with its reasons. */
function raisedFact(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
	contract: PlayerContract,
): Emitted {
	const decision = reasonsFor(state, player, offer.from, offer);
	return { ...madeFact(offer, contract), ...(decision && { decision }) };
}

/**
 * The player decides once his club has let him go. If he asks for more, the
 * club that wants him pays it when it can, in one more round.
 */
export function letHimDecide(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
): MarketStep {
	const contractOn = (terms: PlayerNegotiation) =>
		contractFor(state, player, terms.from, terms);
	const first = askPlayer(state, player, offer, contractOn(offer));
	const decision = decide(state, player, offer);
	if (decision?.answer !== "counter") return first;
	const raised = { ...offer, round: offer.round + 1, salary: decision.ask };
	const contract = contractOn(raised);
	if (limitRefusal(state, raised, contract)) return first;
	const second = askPlayer(state, player, raised, contract);
	return {
		career: second.career,
		facts: [
			...first.facts,
			raisedFact(state, player, raised, contract),
			...second.facts,
		],
	};
}

function sell(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
): MarketStep {
	const { career, facts } = letHimDecide(state, player, offer);
	// Whoever pays the clause asks nobody's leave.
	const agreed =
		offer.kind === "buyout" ? [] : [answered(offer, "club", "accept")];
	return { career, facts: [...agreed, ...facts] };
}

/** Whether denying him the offer unsettles him: he wanted it (N4). */
export const wouldUpset = (
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
) =>
	player.personality !== "loyal" &&
	!state.career.market.unsettled.includes(player.id) &&
	decide(state, player, offer)?.answer === "accept";

/** Denying him an offer he wanted unsettles him, unless he is loyal (N4). */
export function deny(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
): Career {
	const { career } = state;
	if (!wouldUpset(state, player, offer)) return career;
	const { market } = career;
	const unsettled = [...market.unsettled, player.id];
	return { ...career, market: { ...market, unsettled } };
}

const refuse = (
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
): MarketStep => ({
	career: keepNegotiation(deny(state, player, offer), {
		...offer,
		status: "over",
	}),
	facts: [answered(offer, "club", "reject")],
});

/**
 * The club that offered pays `asked` if it is no more than his price and it
 * can; otherwise it comes back with the most it would pay.
 */
function negotiate(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
	asked: number,
): MarketStep {
	const contract = contractFor(state, player, offer.from, offer);
	const club = clubWithout(state, offer);
	const affordable = club ? limitsLeft(club).transfers : 0;
	const price = termsOf(state, player).price ?? 0;
	// It already holds the wages and the place he would take.
	const most = max(offer.fee, min(price, affordable));
	const next = { ...offer, round: offer.round + 1, fee: min(most, asked) };
	const answer = (asked <= most ? sell : askUser)(state, player, next);
	return {
		career: answer.career,
		facts: [
			answered(offer, "club", "counter", { ask: asked }),
			raisedFact(state, player, next, contract),
			...answer.facts,
		],
	};
}

/** Why his club could not let him go with the offer today, if so. */
export function sellRefusal(
	state: MarketState,
	player: MarketPlayer,
	{ kind, from, to }: PlayerNegotiation,
): Rejected | null {
	const clubs = to === null ? [from] : [from, to];
	if (!canTrade(state.season, kind, clubs, state.day))
		return reject("window-closed");
	return (
		lossRefusal(state, player, from) ??
		// Nobody asks the club about a clause.
		(kind === "buyout" ? null : departureRefusal(state, player))
	);
}

/**
 * What asking for more leads to if the club that offers pays it: he answers in
 * the next round, and in the last one he can no longer ask for more himself.
 */
export function raiseLeadsTo(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
): "sells" | "ifPaid" | "lastRound" | "refuses" | null {
	if (offer.kind === "buyout" || offer.round === MAX_ROUNDS) return null;
	const answerIn = (round: number) =>
		decide(state, player, { ...offer, round })?.answer;
	const next = answerIn(offer.round + 1);
	if (next === "accept") return "sells";
	if (next === "counter") return "ifPaid";
	return answerIn(offer.round) === "counter" ? "lastRound" : "refuses";
}

/** The user answers an offer that waits for them. */
export function answerReceived(
	state: MarketState,
	{ offerId, ...reply }: Reply & { readonly offerId: string },
): MarketOutcome {
	const { career } = state;
	const offer = career.market.negotiations.find(
		(other) => other.offerId === offerId,
	);
	if (
		!isPlayers(offer) ||
		offer.status !== "received" ||
		!isUsers(career, offer.to)
	)
		return reject("wrong-action");
	const player = playerIn(state, offer.player);
	// A clause that is paid leaves the club nothing to say (N2).
	if (!player || (offer.kind === "buyout" && reply.answer !== "sell"))
		return reject("wrong-action");
	if (reply.answer === "reject")
		return { ok: true, ...refuse(state, player, offer) };
	const refusal = sellRefusal(state, player, offer);
	if (refusal) return refusal;
	if (reply.answer === "sell")
		return { ok: true, ...sell(state, player, offer) };
	const { buyout } = termsOf(state, player);
	const asked = min(reply.fee, buyout ?? reply.fee);
	if (asked <= offer.fee || offer.round === MAX_ROUNDS)
		return reject("wrong-action");
	return { ok: true, ...negotiate(state, player, offer, asked) };
}
