import type { MarketNegotiation } from "@rift-legends/contracts";
import { pendingOfferAtDayEnd, type TransferWindow } from "../market/windows";
import { max } from "../math/int";
import type { Career } from "./career";
import { completeSquads, offersOf } from "./market-ai";
import { resolveOffer } from "./market-answers";
import { awaitsAnswer } from "./market-budget";
import {
	isMarketDay,
	marketDays,
	seasonWindows,
	windowsOf,
} from "./market-calendar";
import {
	expireOffers,
	inTurn,
	type MarketStep,
	onItsDay,
	type PlayerNegotiation,
} from "./market-deals";
import { chooseClub, on, stands } from "./market-free-agents";
import {
	contractFor,
	isUsers,
	type MarketState,
	playerIn,
} from "./market-people";
import { hush } from "./market-quiet";
import { deny, isPlayers, letHimDecide } from "./market-received";
import type { Round } from "./market-shortlist";
import { chooseStaffClub } from "./staff-market";
import { dayOf } from "./waiting";

// The days the market moves on its own (plan 17, W4; #1617): free agents
// choose, paid clauses take effect and, when the window closes, whatever waits
// expires. The AI clubs offer before that and complete their squads after it
// (#1619, #1742), once the user can answer the players (#1886).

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
	if (offer.kind === "buyout") return letHimDecide(state, player, offer);
	const contract = contractFor(state, player, offer.from, offer);
	return resolveOffer(state, player, offer, contract);
}

/** One day of the market, in the leagues whose windows move on it. */
function roundOn(start: Career, { windows, day }: Round): MarketStep {
	const { season } = on(start, day);
	const windowsIn = (club: string | null) => windowsOf(windows, season, club);
	const moves = ({ from }: MarketNegotiation) =>
		windowsIn(from).some((window) => isMarketDay(window, day));
	const closes = ({ from, to }: MarketNegotiation) =>
		[...windowsIn(from), ...windowsIn(to)].some(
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
	const freeStaff = new Set(
		start.market.negotiations.flatMap((offer) =>
			"staff" in offer && offer.status === "interested" && moves(offer)
				? [offer.staff]
				: [],
		),
	);
	const hired = inTurn(chosen.career, [...freeStaff], (career, id) =>
		chooseStaffClub(on(career, day), id),
	);
	const usersTurn = ({ kind, to }: PlayerNegotiation) =>
		kind !== "buyout" && isUsers(start, to);
	const received = inTurn(
		hired.career,
		waiting(hired.career, "received").filter(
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
		facts: [...chosen.facts, ...hired.facts, ...received.facts, ...over.facts],
	};
}

/** Every day: an international locks a squad on days without a round (W3). */
const daysFrom = (from: number, until: number) =>
	Array.from({ length: max(0, until - from) }, (_, i) => from + i);

/** The market with the AI clubs in it. */
function playWithClubs(
	start: Career,
	windows: readonly TransferWindow[],
	until: number,
): MarketStep {
	const from = dayOf(start.season);
	const rounds = new Set(marketDays(windows, from, until));
	const playDay = (career: Career, day: number) => {
		const round = { windows, day, until };
		if (!rounds.has(day)) return hush(career, completeSquads(career, round));
		const step = inTurn(
			career,
			[offersOf, roundOn, completeSquads],
			(now, play) => play(now, round),
		);
		const closes = (club: string) =>
			windowsOf(windows, on(career, day).season, club).some(
				({ closeDay }) => closeDay === day,
			);
		return hush(career, step, closes);
	};
	return inTurn(start, daysFrom(from, until), (career, day) =>
		onItsDay(playDay(career, day), day),
	);
}

/** The market's days from the last one played until `day`, which plays next. */
export function playMarket(
	career: Career,
	day: number,
	clubsTrade = false,
): MarketStep {
	const { season } = career.season;
	if (!season) return { career, facts: [] };
	if (!clubsTrade && !career.market.negotiations.some(awaitsAnswer))
		return { career, facts: [] };
	const windows = seasonWindows(season);
	if (clubsTrade) return playWithClubs(career, windows, day);
	return inTurn(
		career,
		marketDays(windows, dayOf(career.season), day),
		(now, marketDay) =>
			onItsDay(
				roundOn(now, { windows, day: marketDay, until: day }),
				marketDay,
			),
	);
}
