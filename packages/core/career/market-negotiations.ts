import type {
	MarketNegotiation,
	MarketNegotiations,
} from "@rift-legends/contracts";
import type { TransferWindow } from "../market/windows";
import { min } from "../math/int";
import type { CareerState } from "./career";
import { directorIn, limitsFor, stoppedBy } from "./director-view";
import { clubMarket } from "./market-appraisal";
import { asksToday } from "./market-asks";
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
import { offeredPost } from "./staff-people";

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
export const nextClosing = (windows: readonly TransferWindow[], day: number) =>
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

/** Whether the window lets the talks go on on `day`. */
export function isTradedOn(
	season: MarketState["season"],
	offer: MarketNegotiation,
	day: number,
) {
	const { from, to, kind } = offer;
	// Free staff sign with the window closed too (plan 29, F1).
	if (kind === "sign" && "staff" in offer) return true;
	return canTrade(season, kind, to === null ? [from] : [from, to], day);
}

/** The user was asked for more and can still send another round. */
const canGoOn = (state: MarketState, offer: MarketNegotiation) =>
	offer.from === state.career.team &&
	asksToday(state, offer) !== null &&
	isTradedOn(state.season, offer, state.day);

function statusOf(state: MarketState, offer: MarketNegotiation): Row["status"] {
	if (isUsersToAnswer(state, offer)) return "your-turn";
	if (awaitsAnswer(offer)) return "waiting";
	if (offer.signed) return "agreed";
	return canGoOn(state, offer) ? "your-turn" : "closed";
}

/** When an offer is answered, expires or can no longer go on. */
function lastDay(
	state: MarketState,
	offer: MarketNegotiation,
	status: Row["status"],
) {
	const { career, season, day } = state;
	const all = seasonWindows(season);
	const windowsIn = (club: string | null) => windowsOf(all, season, club);
	if (status === "agreed" || status === "closed") return null;
	const both = [...windowsIn(offer.from), ...windowsIn(offer.to)];
	// A renewal, and someone free of the staff, do not depend on the window.
	const anyDay =
		offer.kind === "renew" || (offer.kind === "sign" && "staff" in offer);
	if (status === "your-turn") return anyDay ? null : nextClosing(both, day);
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
export const isCurrent = (
	{ season, day }: MarketState,
	offer: MarketNegotiation,
) =>
	offer.window ===
	lastWindow(windowsOf(seasonWindows(season), season, offer.from), day);

/**
 * The talks of the user's club that go on, with whether they wait for the
 * user and the last day they can.
 */
export const openTalks = (state: MarketState) =>
	state.career.market.negotiations.flatMap((offer) => {
		const { team } = state.career;
		if (offer.from !== team && offer.to !== team) return [];
		const status = statusOf(state, offer);
		if (status !== "your-turn" && status !== "waiting") return [];
		return [{ offer, status, day: lastDay(state, offer, status) }];
	});

/**
 * The director in it, whether they go on with its own instructions and, while
 * it can go on, why they do not.
 */
function directorTalk(
	state: MarketState,
	offer: MarketNegotiation,
	status: Row["status"],
): Pick<Row, "director"> {
	const isStopped = status === "your-turn" && offer.director;
	const stopped = isStopped ? stoppedBy(state, offer) : null;
	const { director } = directorIn(offer, offer.signed === true, stopped);
	const { own } = limitsFor(state.career, offer);
	return director ? { director: { ...director, ...(own && { own }) } } : {};
}

function rowOf(state: MarketState, offer: MarketNegotiation): Row {
	const { offerId, from, to, kind, round, fee, salary, years } = offer;
	const status = statusOf(state, offer);
	const row = {
		offerId,
		from,
		to,
		kind,
		round,
		fee,
		salary,
		years,
		asks: asksToday(state, offer),
		status,
		day: lastDay(state, offer, status),
		...directorTalk(state, offer, status),
	};
	return "player" in offer
		? { ...row, player: offer.player }
		: { ...row, staff: offer.staff, post: offeredPost(state.career, offer) };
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
