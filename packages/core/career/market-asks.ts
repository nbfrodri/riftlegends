import {
	MAX_ROUNDS,
	type MarketNegotiation,
	type MarketTerms,
} from "@rift-legends/contracts";
import { decide, inRound, termsOf } from "./market-answers";
import type { PlayerNegotiation, StaffNegotiation } from "./market-deals";
import { type MarketPlayer, type MarketState, playerIn } from "./market-people";
import { staffIn, weigh } from "./staff-people";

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

/** What someone would sign for with the rest of the offer as it is. */
function theirFigure(
	by: "player" | "staff",
	decision: ReturnType<typeof inRound>,
	{ salary }: MarketNegotiation,
	asked: Asks,
): Asks | null {
	// A limit is in the way: the quote says which, and they have not changed.
	if (!decision) return asked;
	if (decision.answer === "reject") return null;
	const { answer } = decision;
	return { by, amount: answer === "counter" ? decision.ask : salary };
}

/** The same of the staff, whose club is never asked (plan 29, F2; #1944). */
function staffFigure(state: MarketState, offer: StaffNegotiation, asked: Asks) {
	const member = staffIn(state, offer.staff);
	if (member?.team !== offer.to) return null;
	const decision = inRound(offer, weigh(state, member, offer));
	return theirFigure("staff", decision, offer, asked);
}

/** What is asked for today to go on with `offer`; `null` if nothing would do. */
export function asksToday(
	state: MarketState,
	offer: MarketNegotiation,
): Asks | null {
	const { asks } = offer;
	if (!asks) return null;
	if ("staff" in offer) return staffFigure(state, offer, asks);
	const player = playerIn(state, offer.player);
	if (!player || !isStillThere(state, player, offer)) return null;
	const { price } = termsOf(state, player);
	const isShort = offer.kind === "transfer" && offer.fee < (price ?? 0);
	if (price !== null && (asks.by === "club" || isShort))
		return { by: "club", amount: price };
	return theirFigure("player", decide(state, player, offer), offer, asks);
}

/** The terms of `offer`, with what is asked for today in their place. */
export function askedTerms(
	state: MarketState,
	offer: MarketNegotiation,
): MarketTerms {
	const { fee, salary, years } = offer;
	const asks = asksToday(state, offer);
	if (!asks) return { fee, salary, years };
	return asks.by === "club"
		? { fee: asks.amount, salary, years }
		: { fee, salary: asks.amount, years };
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
