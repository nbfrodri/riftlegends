import type {
	MarketNegotiation,
	MarketNegotiations,
} from "@rift-legends/contracts";
import type { TransferWindow } from "../market/windows";
import { min } from "../math/int";
import type { CareerState } from "./career";
import { clubMarket } from "./market-appraisal";
import { awaitsAnswer } from "./market-budget";
import {
	canTrade,
	lastWindow,
	marketDays,
	seasonWindows,
	windowsOf,
} from "./market-calendar";
import { personOf } from "./market-deals";
import type { MarketState } from "./market-people";

// The `market.negotiations` query (plan 17, market screen; #1881). The
// requests of the players (#1618) are not offers: they will be a list of
// their own.

type Row = MarketNegotiations[number];

const firstOf = (days: readonly number[]) =>
	days.length ? days.reduce(min) : null;

/** The next day the market moves in any of `windows`, today included (W4). */
const nextRoundDay = (windows: readonly TransferWindow[], day: number) =>
	firstOf(marketDays(windows, day, Number.MAX_SAFE_INTEGER));

/** The first day one of `windows` closes, today included. */
const nextClosing = (windows: readonly TransferWindow[], day: number) =>
	firstOf(
		windows
			.map(({ closeDay }) => closeDay)
			.filter((closeDay) => closeDay >= day),
	);

/** The user can sell or refuse; a paid clause leaves them nothing to say. */
const isUsersToAnswer = (
	{ career }: MarketState,
	{ status, kind, to }: MarketNegotiation,
) => status === "received" && kind !== "buyout" && to === career.team;

/** Whether the person has the contract the offer had: it was signed. */
const isSigned = ({ career }: MarketState, offer: MarketNegotiation) =>
	career.contracts.some(
		(contract) =>
			personOf(contract) === personOf(offer) &&
			contract.salary === offer.salary &&
			contract.untilSeason === offer.season + offer.years - 1,
	);

/** The user was asked for more and can still send another round. */
function canGoOn(
	{ career, season, day }: MarketState,
	offer: MarketNegotiation,
) {
	const { asks, from, to, kind } = offer;
	if (!asks || from !== career.team) return false;
	// Free staff sign with the window closed too (plan 29, F1).
	if (kind === "sign" && "staff" in offer) return true;
	return canTrade(season, kind, to === null ? [from] : [from, to], day);
}

function statusOf(state: MarketState, offer: MarketNegotiation): Row["status"] {
	if (isUsersToAnswer(state, offer)) return "your-turn";
	if (awaitsAnswer(offer)) return "waiting";
	if (offer.status === "over")
		return isSigned(state, offer) ? "agreed" : "closed";
	return canGoOn(state, offer) ? "your-turn" : "closed";
}

/** When an offer without an answer has one, or expires. */
function answerDay(state: MarketState, offer: MarketNegotiation) {
	const { career, season, day } = state;
	const all = seasonWindows(season);
	const windowsIn = (club: string | null) => windowsOf(all, season, club);
	if (!awaitsAnswer(offer)) return null;
	const both = [...windowsIn(offer.from), ...windowsIn(offer.to)];
	if (isUsersToAnswer(state, offer)) return nextClosing(both, day);
	// A free person compares them all when the first is due (P7).
	const rivals = career.market.negotiations.filter(
		(other) =>
			other.status === "interested" && personOf(other) === personOf(offer),
	);
	const due = [offer, ...rivals].flatMap(({ from }) => windowsIn(from));
	return firstOf(
		[nextRoundDay(due, day), nextClosing(both, day)].filter(
			(own) => own !== null,
		),
	);
}

/** Whether it belongs to the last window of the club that offers to open. */
const isCurrent = ({ season, day }: MarketState, offer: MarketNegotiation) =>
	offer.window ===
	lastWindow(windowsOf(seasonWindows(season), season, offer.from), day);

function rowOf(state: MarketState, offer: MarketNegotiation): Row {
	const { offerId, from, to, kind, round, fee, salary, years } = offer;
	const row = {
		offerId,
		from,
		to,
		kind,
		round,
		fee,
		salary,
		years,
		asks: offer.asks ?? null,
		status: statusOf(state, offer),
		day: answerDay(state, offer),
	};
	return "player" in offer
		? { ...row, player: offer.player }
		: { ...row, staff: offer.staff, post: offer.post };
}

export function marketNegotiations(
	state: CareerState,
): MarketNegotiations | null {
	const market = clubMarket(state);
	if (!market) return null;
	const { team, market: saved } = market.career;
	return saved.negotiations
		.filter(
			(offer) =>
				(offer.from === team || offer.to === team) &&
				(awaitsAnswer(offer) || isCurrent(market, offer)),
		)
		.map((offer) => rowOf(market, offer));
}
