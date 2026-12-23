import type { MarketNegotiation } from "@rift-legends/contracts";
import { chooseFreeAgentOffer } from "../market/decision";
import { pendingOfferAtDayEnd, type TransferWindow } from "../market/windows";
import type { Career } from "./career";
import {
	answered,
	answeredBack,
	askPlayer,
	limitRefusal,
	resolveOffer,
} from "./market-answers";
import { awaitsAnswer } from "./market-budget";
import {
	canTrade,
	isMarketDay,
	marketDays,
	seasonWindows,
} from "./market-calendar";
import {
	expireOffers,
	inTurn,
	type MarketStep,
	type PlayerNegotiation,
} from "./market-deals";
import {
	contractFor,
	type MarketPlayer,
	type MarketState,
	offerFrom,
	playerIn,
	situationOf,
} from "./market-people";
import { deny, isPlayers, letHimDecide } from "./market-received";
import { isUsers } from "./negotiation";
import { dayOf } from "./waiting";

// The days the market moves on its own (plan 17, W4; #1617): free agents
// choose, paid clauses take effect and, when the window closes, whatever waits
// expires. The AI starts no business here (#1619).

/** Another club may have signed since: each step reads the career anew. */
function on(career: Career, day: number): MarketState {
	const { season } = career.season;
	if (!season) throw new RangeError("The market needs a season");
	return { career, season, day };
}

/** Whether the club can still sign him today, on the terms it offered. */
const stands = (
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
	!limitRefusal(state, offer, contractFor(state, player, offer.from, offer));

/** A free agent chooses among the offers that interest him (P7). */
function chooseClub(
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
	const chosen = offers.find(({ offerId }) => offerId === choice);
	if (!chosen) return inTurn(career, offers, ask);
	const refused = inTurn(
		career,
		offers.filter((offer) => offer !== chosen),
		(now, offer) => {
			const own = decisions.find(({ id }) => id === offer.offerId);
			const details =
				own && "components" in own ? { components: own.components } : {};
			return {
				career: answeredBack(now, offer),
				facts: [answered(offer, "player", "reject", details)],
			};
		},
	);
	const signed = ask(refused.career, chosen);
	return { career: signed.career, facts: [...refused.facts, ...signed.facts] };
}

/** What nobody has to answer any more: a paid clause, or an AI club's offer. */
function resolveReceived(
	state: MarketState,
	offer: PlayerNegotiation,
): MarketStep {
	const { career } = state;
	const player = playerIn(state, offer.player);
	const waits = career.market.negotiations.includes(offer);
	if (!player || !waits || !stands(state, player, offer))
		return { career, facts: [] };
	return offer.kind === "buyout"
		? letHimDecide(state, player, offer)
		: resolveOffer(state, player, offer);
}

/** One day of the market, in the leagues whose windows move on it. */
function roundOn(
	windows: readonly TransferWindow[],
	start: Career,
	day: number,
): MarketStep {
	const { teams } = on(start, day).season.graph;
	const windowsOf = (club: string | null) =>
		windows.filter(
			({ league }) => club !== null && teams.get(club)?.competition === league,
		);
	const moves = ({ from }: MarketNegotiation) =>
		windowsOf(from).some((window) => isMarketDay(window, day));
	const closes = ({ from, to }: MarketNegotiation) =>
		[...windowsOf(from), ...windowsOf(to)].some(
			(window) => pendingOfferAtDayEnd(window, day) === "expired",
		);
	const waiting = ({ market }: Career, status: MarketNegotiation["status"]) =>
		market.negotiations
			.filter(isPlayers)
			.filter((offer) => offer.status === status);
	const free = new Set(
		waiting(start, "interested")
			.filter(moves)
			.map(({ player }) => player),
	);
	const chosen = inTurn(start, [...free], (career, id) => {
		const state = on(career, day);
		const player = playerIn(state, id);
		return player
			? chooseClub(
					state,
					player,
					// Those of a league whose market does not move today as well.
					waiting(career, "interested").filter((offer) => offer.player === id),
				)
			: { career, facts: [] };
	});
	const usersTurn = ({ kind, to }: PlayerNegotiation) =>
		kind !== "buyout" && isUsers(start, to);
	const received = inTurn(
		chosen.career,
		waiting(chosen.career, "received").filter(
			// Before either window closes, or a paid clause could be let expire.
			(offer) => !usersTurn(offer) && (moves(offer) || closes(offer)),
		),
		(career, offer) => resolveReceived(on(career, day), offer),
	);
	const ignored = inTurn(
		received.career,
		waiting(received.career, "received").filter(
			(offer) => usersTurn(offer) && closes(offer),
		),
		(career, offer) => {
			const state = on(career, day);
			const player = playerIn(state, offer.player);
			return {
				career: player ? deny(state, player, offer) : career,
				facts: [],
			};
		},
	);
	const over = expireOffers(
		ignored.career,
		(offer) => awaitsAnswer(offer) && closes(offer),
	);
	return {
		career: over.career,
		facts: [...chosen.facts, ...received.facts, ...over.facts],
	};
}

/** The market's days from the last one played until `day`, which plays next. */
export function playMarket(career: Career, day: number): MarketStep {
	const { season } = career.season;
	if (!season || !career.market.negotiations.some(awaitsAnswer))
		return { career, facts: [] };
	const windows = seasonWindows(season);
	return inTurn(
		career,
		marketDays(windows, dayOf(career.season), day),
		(now, marketDay) => roundOn(windows, now, marketDay),
	);
}
