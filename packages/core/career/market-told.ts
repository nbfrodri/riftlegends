import type { Emitted } from "../server/dispatcher";
import type { Career, CareerState } from "./career";
import { answered } from "./market-answers";
import { onItsDay } from "./market-deals";
import { marketNegotiations } from "./market-negotiations";
import { contractFor, type MarketState, playerIn } from "./market-people";
import { isPlayers } from "./market-received";
import { askUser, madeFact } from "./negotiation";
import { staffContractFor, staffIn } from "./staff-people";
import { dayOf } from "./waiting";

type Offer = Career["market"]["negotiations"][number];

/** The offer as it stands, and the last thing said about it. */
function offerFacts(state: MarketState, offer: Offer): Emitted[] {
	const { asks } = offer;
	if (!isPlayers(offer)) {
		const member = staffIn(state, offer.staff);
		if (!member) return [];
		const made = madeFact(offer, staffContractFor(state, member, offer));
		return asks
			? [made, answered(offer, asks.by, "counter", { ask: asks.amount })]
			: [made, answered(offer, "staff", "interested")];
	}
	const player = playerIn(state, offer.player);
	if (!player) return [];
	const made = madeFact(offer, contractFor(state, player, offer.from, offer));
	if (offer.status === "received")
		return [made, ...askUser(state, player, offer).facts];
	return asks
		? [made, answered(offer, asks.by, "counter", { ask: asks.amount })]
		: [made, answered(offer, "player", "interested")];
}

/**
 * What a new manager finds open in the club's market (plan 56, G1). The career
 * hushes what the AI clubs negotiate (#1619), so no fact had told it, except an
 * offer that waits for its answer (#1432). That one is told again, without the
 * old manager's reasons: the mail only follows what its club offers from the
 * arrival on, and the market's views read the last telling of each offer, which
 * is the user's now.
 */
export function openTalks(state: CareerState): readonly Emitted[] {
	const { career } = state;
	const season = career?.season.season;
	if (!career || !season) return [];
	const open = new Set(
		(marketNegotiations(state) ?? []).flatMap(({ offerId, status }) =>
			status === "your-turn" || status === "waiting" ? [offerId] : [],
		),
	);
	const day = dayOf(career.season);
	const facts = career.market.negotiations
		.filter(({ offerId }) => open.has(offerId))
		.flatMap((offer) => offerFacts({ career, season, day }, offer));
	return onItsDay({ career, facts }, day).facts;
}
