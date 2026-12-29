import type { MarketOpinions, StaffId } from "@rift-legends/contracts";
import type { CareerState } from "./career";
import { clubMarket } from "./market-appraisal";
import { asksToday } from "./market-asks";
import type { StaffNegotiation } from "./market-deals";
import { opinionOf, ownOffer, reasonsOf } from "./market-opinions";
import { type MarketState, playsIn } from "./market-people";
import { waits } from "./staff-market";
import { type StaffPerson, staffIn, weigh, weighedIn } from "./staff-people";

// `market.opinions` for the staff (plan 29, hiring, U3; #1944): what they say
// of the user's last offer. No club asks the user for them and they ask for
// nothing, so there is no more.

function ownView(
	state: MarketState,
	member: StaffPerson,
	offer: StaffNegotiation,
): MarketOpinions["own"] {
	const { offerId } = offer;
	// Whoever left the club it went to has nothing to say.
	if (member.team !== offer.to) return { offerId, opinion: null, met: null };
	const asks = asksToday(state, offer);
	const opinion = opinionOf(offer, {
		asks,
		reasons: reasonsOf(weighedIn(state, member, offer)),
		likes: () => weigh(state, member, offer).answer === "accept",
	});
	const met = waits(state, offer) ? "chooses" : "signs";
	return { offerId, opinion, met: asks && met };
}

export function staffOpinions(
	career: CareerState,
	{ staff }: { readonly staff: StaffId },
): MarketOpinions | null {
	const state = clubMarket(career);
	const member = state && staffIn(state, staff);
	if (!state || !member || !playsIn(state, member)) return null;
	const own = ownOffer(
		state,
		state.career.market.negotiations.filter(
			(offer): offer is StaffNegotiation =>
				"staff" in offer && offer.staff === staff,
		),
	);
	return {
		received: [],
		own: own ? ownView(state, member, own) : null,
		request: null,
	};
}
