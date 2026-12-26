import { MAX_ROUNDS, type MarketNegotiation } from "@rift-legends/contracts";
import { decide, termsOf } from "./market-answers";
import type { PlayerNegotiation } from "./market-deals";
import { type MarketPlayer, type MarketState, playerIn } from "./market-people";

// The figure an offer has to reach, today (plan 17, U2; #1620). The answer that
// asked for it may be days old: his club signs people meanwhile, or its price
// moves, and the command answers with what there is now.

type Asks = NonNullable<MarketNegotiation["asks"]>;

/** Whether he is still where the offer went, with something to sell. */
export const isStillThere = (
	state: MarketState,
	player: MarketPlayer,
	{ kind, to }: PlayerNegotiation,
) =>
	player.team === to &&
	(kind !== "transfer" || termsOf(state, player).price !== null);

/** What `player` would sign for with the rest of the offer as it is. */
function hisFigure(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
	asked: Asks,
): Asks | null {
	const decision = decide(state, player, offer);
	// A limit is in the way: the quote says which, and he has not changed.
	if (!decision) return asked;
	if (decision.answer === "reject") return null;
	return {
		by: "player",
		amount: decision.answer === "counter" ? decision.ask : offer.salary,
	};
}

/** What is asked for today to go on with `offer`; `null` if nothing would do. */
export function asksToday(
	state: MarketState,
	offer: MarketNegotiation,
): Asks | null {
	const { asks } = offer;
	if (!asks || !("player" in offer)) return asks ?? null;
	const player = playerIn(state, offer.player);
	if (!player || !isStillThere(state, player, offer)) return null;
	const { price } = termsOf(state, player);
	const isShort = offer.kind === "transfer" && offer.fee < (price ?? 0);
	if (price !== null && (asks.by === "club" || isShort))
		return { by: "club", amount: price };
	return hisFigure(state, player, offer, asks);
}

/** What giving the figure asked for today leads to. */
export function metBy(
	state: MarketState,
	offer: PlayerNegotiation,
): "signs" | "chooses" | "asksHim" | null {
	const asks = asksToday(state, offer);
	if (!asks || offer.round === MAX_ROUNDS) return null;
	if (asks.by === "club") return "asksHim";
	// A free agent hears the others too (D2).
	return offer.kind === "sign" ? "chooses" : "signs";
}
