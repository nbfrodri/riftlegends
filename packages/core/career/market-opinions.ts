import {
	MAX_ROUNDS,
	type MarketNegotiation,
	type MarketOpinions,
} from "@rift-legends/contracts";
import { sellContract } from "../finance/limits";
import { type componentsOf, playerComponents } from "../market/decision";
import type { CareerState } from "./career";
import { decide, type Rejected, termsOf } from "./market-answers";
import { clubMarket, limitsView } from "./market-appraisal";
import { asksToday, isStillThere, metBy } from "./market-asks";
import { awaitsAnswer, clubFinances } from "./market-budget";
import { wouldUpset } from "./market-club-answer";
import type { PlayerNegotiation } from "./market-deals";
import { isCurrent } from "./market-negotiations";
import { clubView, type PlayerAsked } from "./market-outlook";
import {
	isUsers,
	type MarketPlayer,
	type MarketState,
	offerFrom,
	playerIn,
	playsIn,
	situationOf,
} from "./market-people";
import { openMarket } from "./market-quote";
import { isPlayers, raiseLeadsTo, sellRefusal } from "./market-received";
import { effectOf } from "./market-seen";
import { outlook, refusalUpsets, windowOf } from "./request-wishes";

// The `market.opinions` query (plan 17, U1 to U4; #1620): what a player says of
// the offers under way and of what he asks for. It asks the same functions that
// answer the offers, so what the user reads is what their answer will do.

type Received = MarketOpinions["received"][number];
type Opinion = Received["opinion"];

export const reasonsOf = (
	components: ReturnType<typeof componentsOf>,
): Opinion["reasons"] =>
	components.map(({ factor, weight, points }) => ({
		factor,
		weight,
		effect: effectOf(points),
	}));

/** The club that offers and what weighs in the offer for him. */
function weighed(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
) {
	const club = offerFrom(state, player, offer.from, {
		...offer,
		id: offer.offerId,
	});
	const situation = situationOf(state, player, offer.from, offer.window);
	return { club, reasons: reasonsOf(playerComponents(situation, club)) };
}

function receivedView(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
	/** Why nothing at all can be done now, such as a day half played. */
	halted: Rejected | null,
): Received | null {
	const { team } = state.career;
	const finances = clubFinances(state, team);
	if (!finances) return null;
	const { club, reasons } = weighed(state, player, offer);
	const decision = decide(state, player, offer);
	const refusal = halted ?? sellRefusal(state, player, offer);
	return {
		offerId: offer.offerId,
		opinion: {
			answer: decision?.answer ?? "reject",
			ask: decision?.answer === "counter" ? decision.ask : null,
			reasons,
		},
		club: clubView(state, player, club),
		raise: raiseLeadsTo(state, player, offer),
		upsets: offer.kind === "buyout" ? null : wouldUpset(state, player, offer),
		sale: {
			refusal: refusal?.error ?? null,
			limits: limitsView(
				state,
				sellContract(finances, { player: player.id }, offer.fee),
			),
		},
	};
}

/** Whether he was not asked, or left the club that was. */
function wasNotAsked(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
	asks: PlayerNegotiation["asks"] | null,
) {
	if (!isStillThere(state, player, offer) || asks?.by === "club") return true;
	// In the last round his club says no without a figure (P3).
	return (
		offer.kind === "transfer" &&
		offer.round === MAX_ROUNDS &&
		offer.fee < (termsOf(state, player).price ?? 0)
	);
}

/**
 * What they say of the user's `offer`: the figure they ask for today, if any,
 * or whether they `like` it.
 */
export function opinionOf(
	{ kind, status }: MarketNegotiation,
	{
		asks,
		reasons,
		likes,
	}: Pick<Opinion, "reasons"> & {
		readonly asks: MarketNegotiation["asks"] | null;
		readonly likes: () => boolean;
	},
): Opinion {
	if (asks) return { answer: "counter", ask: asks.amount, reasons };
	// Someone free only waits, even if the offer was taken back since.
	const waits = kind === "sign" && (status === "interested" || likes());
	return { answer: waits ? "interested" : "reject", ask: null, reasons };
}

/** The user's last one of `offers` in this window, until it is signed. */
export const ownOffer = <O extends MarketNegotiation>(
	state: MarketState,
	offers: readonly O[],
) =>
	offers.find(
		(offer) =>
			offer.from === state.career.team &&
			!offer.signed &&
			!offer.lost &&
			(awaitsAnswer(offer) || isCurrent(state, offer)),
	);

/** What he says of the user's offer, with the figure he asks for today. */
function ownOpinion(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
): Opinion | null {
	const asks = asksToday(state, offer);
	if (wasNotAsked(state, player, offer, asks)) return null;
	const { reasons } = weighed(state, player, offer);
	const likes = () => decide(state, player, offer)?.answer === "accept";
	return opinionOf(offer, { asks, reasons, likes });
}

function requestView(
	state: MarketState,
	player: MarketPlayer,
	halted: Rejected | null,
): MarketOpinions["request"] {
	const request = state.career.market.requests.find(
		(other) => other.player === player.id && other.status === "open",
	);
	const view = request && outlook(state, player, windowOf(state).window);
	if (!view) return null;
	const { kind, until } = request;
	return {
		kind,
		until,
		refusal: halted?.error ?? null,
		upsets: refusalUpsets(state.career, request),
		...(request.missedSeason && { missedSeason: true }),
		...(view.ignoredAmbition && { ignoredAmbition: true }),
		reasons: reasonsOf(view.components),
	};
}

export function marketOpinions(
	career: CareerState,
	{ player: id }: PlayerAsked,
): MarketOpinions | null {
	const state = clubMarket(career);
	const player = state && playerIn(state, id);
	if (!state || !player || !playsIn(state, player)) return null;
	const offers = state.career.market.negotiations
		.filter(isPlayers)
		.filter((offer) => offer.player === id);
	const own = ownOffer(state, offers);
	const open = openMarket(career);
	const halted = open.ok ? null : open;
	return {
		received: offers
			.filter(
				({ status, to }) => status === "received" && isUsers(state.career, to),
			)
			.map((offer) => receivedView(state, player, offer, halted))
			.filter((view) => view !== null),
		own: own
			? {
					offerId: own.offerId,
					opinion: ownOpinion(state, player, own),
					met: metBy(state, own),
				}
			: null,
		request: requestView(state, player, halted),
	};
}
