import { MAX_ROUNDS } from "@rift-legends/contracts";
import { reject } from "../server/reject";
import { lastWindow, seasonWindows } from "./market-calendar";
import { leagueOf, type MarketState, offerIdOf } from "./market-people";

// Where an offer goes among the ones of its window (plan 17, N3 and P3; #1617).

/**
 * The negotiation of `from` with a person in its window: its id and how it
 * stands. They have only one, as a player or as staff. If they signed for
 * another club, it starts again with that one.
 */
export function talksIn(state: MarketState, from: string, person: string) {
	const { season, career, day } = state;
	const league = leagueOf(state, from);
	const window = lastWindow(
		seasonWindows(season).filter((own) => own.league === league),
		day,
	);
	const offerId = offerIdOf(season.year, window, from, person);
	const previous = career.market.negotiations.find(
		(offer) => offer.offerId === offerId && !offer.lost,
	);
	return { offerId, window, previous };
}

/**
 * The offer's place among the ones of its window: its id and its round. There
 * is no next round while the user has to answer it, nor after a deal or the last
 * one (P3), which can leave a free person still to choose.
 */
export function nextRound(state: MarketState, from: string, person: string) {
	const { offerId, window, previous } = talksIn(state, from, person);
	const round = (previous?.round ?? 0) + 1;
	if (previous?.status === "received") return reject("wrong-action");
	if (previous?.status === "over" || round > MAX_ROUNDS)
		return reject("negotiation-over");
	return { ok: true as const, offerId, window, round };
}
