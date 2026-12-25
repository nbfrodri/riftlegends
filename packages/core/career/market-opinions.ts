import {
	MAX_ROUNDS,
	type MarketOpinions,
	type marketQueries,
} from "@rift-legends/contracts";
import type { z } from "zod";
import { limitsLeft, sellContract } from "../finance/limits";
import { playerComponents } from "../market/decision";
import type { CareerState } from "./career";
import { decide, type Rejected, termsOf } from "./market-answers";
import { clubMarket, limitsView } from "./market-appraisal";
import { awaitsAnswer, clubFinances } from "./market-budget";
import type { PlayerNegotiation } from "./market-deals";
import { isCurrent } from "./market-negotiations";
import { clubView, effectOf } from "./market-outlook";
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
import { isPlayers, sellRefusal, wouldUpset } from "./market-received";
import { outlook, windowOf } from "./request-wishes";

// The `market.opinions` query (plan 17, U1 to U4; #1620): what a player says of
// the offers under way and of what he asks for. It asks the same functions that
// answer the offers, so what the user reads is what their answer will do.

type Received = MarketOpinions["received"][number];
type Opinion = Received["opinion"];

const reasonsOf = (
	components: ReturnType<typeof playerComponents>,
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
		club: clubView(state, player, club, 0),
		upsets: offer.kind === "buyout" ? null : wouldUpset(state, player, offer),
		sale: {
			refusal: refusal?.error ?? null,
			limits: limitsView(
				state,
				limitsLeft(sellContract(finances, { player: player.id }, offer.fee)),
			),
		},
	};
}

/** Whether his club turned the offer down, so nobody asked him. */
function clubRefused(
	state: MarketState,
	player: MarketPlayer,
	{ kind, asks, round, fee }: PlayerNegotiation,
) {
	if (asks) return asks.by === "club";
	// In the last round it says no without a figure (P3).
	const { price } = termsOf(state, player);
	return (
		kind === "transfer" && round === MAX_ROUNDS && price !== null && fee < price
	);
}

/** What he said of the user's offer; it keeps the figure he asked for. */
function ownOpinion(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
): Opinion | null {
	if (clubRefused(state, player, offer)) return null;
	const { reasons } = weighed(state, player, offer);
	if (offer.asks) return { answer: "counter", ask: offer.asks.amount, reasons };
	// A free agent's yes only waits, even if the offer was taken back since.
	const likes =
		offer.kind === "sign" &&
		(offer.status === "interested" ||
			decide(state, player, offer)?.answer === "accept");
	return { answer: likes ? "interested" : "reject", ask: null, reasons };
}

function requestView(
	state: MarketState,
	player: MarketPlayer,
): MarketOpinions["request"] {
	const request = state.career.market.requests.find(
		(other) => other.player === player.id && other.status === "open",
	);
	const view = request && outlook(state, player, windowOf(state).window);
	if (!view) return null;
	const { kind, until } = request;
	return { kind, until, reasons: reasonsOf(view.components) };
}

export function marketOpinions(
	career: CareerState,
	{ player: id }: z.infer<(typeof marketQueries)["market.opinions"]>,
): MarketOpinions | null {
	const state = clubMarket(career);
	const player = state && playerIn(state, id);
	if (!state || !player || !playsIn(state, player)) return null;
	const { team, market } = state.career;
	const offers = market.negotiations
		.filter(isPlayers)
		.filter((offer) => offer.player === id);
	const own = offers.find(
		(offer) =>
			offer.from === team &&
			!offer.signed &&
			(awaitsAnswer(offer) || isCurrent(state, offer)),
	);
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
			? { offerId: own.offerId, opinion: ownOpinion(state, player, own) }
			: null,
		request: requestView(state, player),
	};
}
