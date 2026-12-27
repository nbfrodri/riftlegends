import type { SeasonStop } from "@rift-legends/contracts";
import { reject } from "../server/reject";
import type { Career, CareerState } from "./career";
import { clubMarket } from "./market-appraisal";
import { awaitsAnswer } from "./market-budget";
import { canTrade, seasonWindows, windowsOf } from "./market-calendar";
import { on } from "./market-free-agents";
import type { MarketState } from "./market-people";
import { squadsOf, vacanciesOf } from "./market-squads";
import { nextDay } from "./season-days";
import { dayOf } from "./waiting";

// What of the market stops «Continuar» (plan 17, P8 and P9; #1741). It is read
// from the state each day, so nothing is saved: whoever drives the season
// stops at what was not there before.

const own = ({ career, season }: MarketState) =>
	windowsOf(seasonWindows(season), season, career.team);

/** The positions of the user's club nobody plays. */
function missingIn(state: MarketState) {
	const squad = squadsOf(state).clubs.get(state.career.team);
	return squad ? vacanciesOf(squad).map(({ role }) => role) : [];
}

/** The offers the user makes and gets: what is news, and what lapses. */
function offerStops({ career, season }: MarketState, next: number | undefined) {
	const { team, market } = career;
	return market.negotiations.flatMap(
		({ offerId, round, from, to, status }): SeasonStop[] => {
			const id = `${offerId}/${round}`;
			if (from === team)
				return status === "over" ? [{ kind: "answer", id }] : [];
			if (status !== "received" || to !== team) return [];
			const lapses =
				next !== undefined && !canTrade(season, "transfer", [from, to], next);
			return [{ kind: "offer", id }, ...(lapses ? [due(id)] : [])];
		},
	);
}

const due = (id: string): SeasonStop => ({ kind: "due", id });

/** The last day of a window, if there is something left to do in it (P9). */
function lastDayStop(state: MarketState): SeasonStop[] {
	const { career, day } = state;
	if (!own(state).some(({ closeDay }) => closeDay === day)) return [];
	const missing = missingIn(state);
	const talks = career.market.negotiations.some(
		(offer) =>
			(offer.from === career.team && offer.status === "open") ||
			((offer.from === career.team || offer.to === career.team) &&
				awaitsAnswer(offer)),
	);
	if (!missing.length && !talks) return [];
	return [
		{ kind: "lastDay", id: `${day}`, ...(missing.length && { missing }) },
	];
}

/** Every stop of the user's today; none for whoever has no club. */
export function marketStops(state: CareerState): SeasonStop[] {
	const market = clubMarket(state);
	if (!market) return [];
	const { career, day } = market;
	const next = nextDay(career.season);
	const open = own(market).find(
		({ openDay, closeDay }) => openDay <= day && day <= closeDay,
	);
	return [
		...(open ? [{ kind: "opens" as const, id: `${open.openDay}` }] : []),
		...offerStops(market, next),
		...career.market.requests.flatMap(({ player, status, until }) =>
			status === "open" && next !== undefined && until < next
				? [due(player)]
				: [],
		),
		...lastDayStop(market),
	];
}

/**
 * Why the season cannot go on to `day`: the window of the user's club closes
 * before it and the market of that last day, already `played`, has left a
 * position with nobody (P9).
 */
export function closedShort(before: Career, played: Career, day: number) {
	const { season } = before.season;
	if (!season || before.sacked) return null;
	const from = dayOf(before.season);
	const market = on(played, from);
	const closes = own(market).some(
		({ closeDay }) => from <= closeDay && closeDay < day,
	);
	const missing = closes ? missingIn(market) : [];
	return missing.length
		? reject("roster-minimum", { role: missing.join(", ") })
		: null;
}
