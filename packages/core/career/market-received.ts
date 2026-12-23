import {
	MAX_ROUNDS,
	type MarketNegotiation,
	type PlayerContract,
} from "@rift-legends/contracts";
import { max, min } from "../math/int";
import { reject } from "../server/reject";
import {
	answered,
	askPlayer,
	decide,
	keepNegotiation,
	limitRefusal,
	termsOf,
} from "./market-answers";
import { canTrade } from "./market-calendar";
import type { MarketStep, PlayerNegotiation } from "./market-deals";
import {
	contractFor,
	type MarketPlayer,
	type MarketState,
	playerIn,
} from "./market-people";
import { askUser, isUsers, type MarketOutcome, madeFact } from "./negotiation";

// The user's answer to an offer for one of their players (plan 17, N2 to N4;
// #1617), and what the AI club that made it does next.

export type Reply =
	| { readonly answer: "reject" }
	| { readonly answer: "sell" }
	| { readonly answer: "negotiate"; readonly fee: number };

export const isPlayers = (
	offer: MarketNegotiation | undefined,
): offer is PlayerNegotiation => offer !== undefined && "player" in offer;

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
		facts: [...first.facts, madeFact(raised, contract), ...second.facts],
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

/** Refusing an offer he wanted unsettles him, unless he is loyal (N4). */
function refuse(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
): MarketStep {
	const { market } = state.career;
	const wanted = decide(state, player, offer)?.answer === "accept";
	const stays =
		player.personality === "loyal" || market.unsettled.includes(player.id);
	const career = {
		...state.career,
		market: {
			...market,
			unsettled:
				wanted && !stays ? [...market.unsettled, player.id] : market.unsettled,
		},
	};
	return {
		career: keepNegotiation(career, { ...offer, status: "over" }),
		facts: [answered(offer, "club", "reject")],
	};
}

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
	const contract: PlayerContract = contractFor(
		state,
		player,
		offer.from,
		offer,
	);
	const pays = (fee: number) =>
		!limitRefusal(state, { ...offer, fee }, contract);
	const ceiling = max(offer.fee, termsOf(state, player).price ?? 0);
	const agreed = asked <= ceiling && pays(asked);
	const best = pays(ceiling) ? ceiling : offer.fee;
	const next = {
		...offer,
		round: offer.round + 1,
		fee: agreed ? asked : min(best, asked),
	};
	const answer = (agreed ? sell : askUser)(state, player, next);
	return {
		career: answer.career,
		facts: [
			answered(offer, "club", "counter", { ask: asked }),
			madeFact(next, contract),
			...answer.facts,
		],
	};
}

/** The user answers an offer that waits for them. */
export function answerReceived(
	state: MarketState,
	{ offerId, ...reply }: Reply & { readonly offerId: string },
): MarketOutcome {
	const { career, season, day } = state;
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
	if (!canTrade(season, offer.kind, [offer.from, career.team], day))
		return reject("window-closed");
	if (reply.answer === "sell")
		return { ok: true, ...sell(state, player, offer) };
	const { buyout } = termsOf(state, player);
	const asked = min(reply.fee, buyout ?? reply.fee);
	if (asked <= offer.fee || offer.round === MAX_ROUNDS)
		return reject("wrong-action");
	return { ok: true, ...negotiate(state, player, offer, asked) };
}
