import { reject } from "../../server/reject";
import { answered, answeredBack, type Rejected } from "../market-answers";
import {
	inTurn,
	type MarketStep,
	onItsDay,
	type PlayerNegotiation,
} from "../market-deals";
import { isUsers, type MarketState, playerIn } from "../market-people";
import { squadsOf } from "../market-squads";

// The word of signing nobody until a window closes (plan 55, §4; #2088). It
// cannot be broken: the offer is refused, unless it covers an empty position.
// It is about players: the staff and whoever renews do not count.

const isCovered = (
	state: MarketState,
	{ from, player }: Pick<PlayerNegotiation, "from" | "player">,
) => {
	const role = playerIn(state, player)?.role;
	return (
		role !== undefined && !!squadsOf(state).clubs.get(from)?.starters.has(role)
	);
};

/** Why the user's word forbids `offer`, if so. */
export function signingRefusal(
	state: MarketState,
	offer: PlayerNegotiation,
): Rejected | null {
	const { career } = state;
	const isForbidden =
		offer.kind !== "renew" &&
		isUsers(career, offer.from) &&
		career.dilemmas.promises.some(({ on }) => on.kind === "noSignings") &&
		isCovered(state, offer);
	return isForbidden ? reject("promised-no-signings") : null;
}

/**
 * The offers of the user's club that free agents still think about and the
 * word forbids.
 */
export const forbiddenOffers = (state: MarketState) =>
	state.career.market.negotiations.filter(
		(offer): offer is PlayerNegotiation =>
			"player" in offer &&
			offer.status === "interested" &&
			signingRefusal(state, offer) !== null,
	);

/** Takes them back: as it is given and once their position is filled. */
export function withdrawSignings(state: MarketState): MarketStep {
	const forbidden = forbiddenOffers(state);
	const withdrawn = inTurn(state.career, forbidden, (next, offer) => ({
		career: answeredBack(next, offer),
		facts: [answered(offer, "club", "withdrawn")],
	}));
	return onItsDay(withdrawn, state.day);
}
