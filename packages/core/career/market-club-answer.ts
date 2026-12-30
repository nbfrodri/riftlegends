import { MAX_ROUNDS, type PlayerContract } from "@rift-legends/contracts";
import type { Career } from "./career";
import {
	answered,
	answeredBack,
	askPlayer,
	decide,
	termsOf,
} from "./market-answers";
import type { MarketStep, PlayerNegotiation } from "./market-deals";
import type { MarketPlayer, MarketState } from "./market-people";

// What the club that has a player answers to an offer for him (plan 17, N2 and
// N4; #1617, #1763), and what a no leaves in him, whoever manages the club.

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

/** An AI club answers: at its price or above it, yes (N2). */
function askClub(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
): { readonly sells: boolean } & MarketStep {
	const { price } = termsOf(state, player);
	const { career } = state;
	if (offer.kind !== "transfer") return { sells: true, career, facts: [] };
	if (price !== null && offer.fee >= price)
		return { sells: true, career, facts: [answered(offer, "club", "accept")] };
	const amount = offer.round < MAX_ROUNDS ? price : null;
	const asks = amount === null ? undefined : { by: "club" as const, amount };
	return {
		sells: false,
		// Its last no is that of the user who refuses: he may mind it (N4).
		career: answeredBack(
			asks ? career : deny(state, player, offer),
			offer,
			asks,
		),
		facts: [
			asks
				? answered(offer, "club", "counter", { ask: asks.amount })
				: answered(offer, "club", "reject"),
		],
	};
}

/** The club, unless the user has it, and then the player answer an offer. */
export function resolveOffer(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
	contract: PlayerContract,
): MarketStep {
	const club = askClub(state, player, offer);
	if (!club.sells) return club;
	const own = askPlayer(state, player, offer, contract);
	return { career: own.career, facts: [...club.facts, ...own.facts] };
}
