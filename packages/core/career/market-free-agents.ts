import { chooseFreeAgentOffer } from "../market/free-agent";
import type { Career } from "./career";
import { signingRefusal } from "./dilemmas/signings";
import { askPlayer, limitRefusal } from "./market-answers";
import { canTrade } from "./market-calendar";
import { answerAll } from "./market-choice";
import { lossRefusal } from "./market-cover";
import type { MarketStep, PlayerNegotiation } from "./market-deals";
import {
	contractFor,
	type MarketPlayer,
	type MarketState,
	offerFrom,
	situationOf,
} from "./market-people";

// The free agents' turn in a round of the market (plan 17, P7; #1617).

/** Another club may have signed since: each step reads the career anew. */
export function on(career: Career, day: number): MarketState {
	const { season } = career.season;
	if (!season) throw new RangeError("The market needs a season");
	return { career, season, day };
}

/** Whether the club can still sign him today, on the terms it offered. */
export const stands = (
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
) =>
	canTrade(
		state.season,
		offer.kind,
		offer.to === null ? [offer.from] : [offer.from, offer.to],
		state.day,
	) &&
	!signingRefusal(state, offer) &&
	!lossRefusal(state, player, offer.from) &&
	!limitRefusal(state, offer, contractFor(state, player, offer.from, offer));

/** A free agent chooses among the offers that interest him (P7). */
export function chooseClub(
	state: MarketState,
	player: MarketPlayer,
	interested: readonly PlayerNegotiation[],
): MarketStep {
	const { career, day } = state;
	const offers = interested.filter((offer) => stands(state, player, offer));
	const [first] = offers;
	if (!first) return { career, facts: [] };
	const { choice, decisions } = chooseFreeAgentOffer(
		{
			...situationOf(state, player, first.from, first.window),
			current: null,
		},
		offers.map((offer) => ({
			...offerFrom(state, player, offer.from, { ...offer, id: offer.offerId }),
			window: offer.window,
		})),
	);
	const ask = (now: Career, offer: PlayerNegotiation) =>
		askPlayer(
			on(now, day),
			player,
			offer,
			contractFor(state, player, offer.from, offer),
		);
	return answerAll(career, offers, { by: "player", choice, decisions, ask });
}
