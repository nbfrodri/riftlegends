import {
	type MarketNegotiation,
	playerId,
	type SeasonStop,
} from "@rift-legends/contracts";
import { reject } from "../server/reject";
import type { Career, CareerState } from "./career";
import { clubMarket } from "./market-appraisal";
import { seasonWindows, windowsOf } from "./market-calendar";
import { on } from "./market-free-agents";
import { isTradedOn, openTalks } from "./market-negotiations";
import { everyone, type MarketState } from "./market-people";
import { squadsOf, vacanciesOf } from "./market-squads";
import { dayOf } from "./waiting";

// What of the market stops «Continuar» (plan 17, P8 and P9; #1741). It is read
// from the state each day, so nothing is saved: whoever drives the season
// stops at what it has not told yet.

const own = ({ career, season }: MarketState) =>
	windowsOf(seasonWindows(season), season, career.team);

/** The positions of the user's club nobody plays. */
function missingIn(state: MarketState) {
	const squad = squadsOf(state).clubs.get(state.career.team);
	return squad ? vacanciesOf(squad).map(({ role }) => role) : [];
}

const idOf = ({ offerId, round, lost }: MarketNegotiation) =>
	lost ? `${offerId}/lost` : `${offerId}/${round}`;

type Talks = ReturnType<typeof openTalks>;

/** What is news of the offers the user makes and gets. */
function offerStops({ career }: MarketState): SeasonStop[] {
	const { team, market } = career;
	return market.negotiations.flatMap((offer): SeasonStop[] => {
		const id = idOf(offer);
		if (offer.from === team)
			return offer.status === "over" || offer.asks
				? [{ kind: "answer", id }]
				: [];
		return offer.status === "received" && offer.to === team
			? [{ kind: "offer", id }]
			: [];
	});
}

/** What waits for the user today and can no longer be answered on `next`. */
const lapsing = (
	{ career, season }: MarketState,
	talks: Talks,
	next: number,
): SeasonStop[] => [
	...talks.flatMap(({ offer, status }) =>
		status === "your-turn" && !isTradedOn(season, offer, next)
			? [due(idOf(offer))]
			: [],
	),
	...career.market.requests.flatMap(({ player, status, until }) =>
		status === "open" && until < next ? [due(player)] : [],
	),
];

const due = (id: string): SeasonStop => ({ kind: "due", id });

/**
 * The last day of a window, if there is something left to do in it (P9): talks
 * it ends or a position with nobody.
 */
function lastDayStop(state: MarketState, talks: Talks): SeasonStop[] {
	const missing = missingIn(state);
	if (!missing.length && !talks.some(({ day }) => day !== null)) return [];
	const coming = new Set(
		talks.flatMap(({ offer, status }) =>
			status === "waiting" && "player" in offer ? [offer.player] : [],
		),
	);
	const covered = new Set(
		everyone(state.season)
			.filter(({ id }) => coming.has(playerId.parse(id)))
			.map(({ role }) => role),
	);
	return [
		{
			kind: "lastDay",
			id: `${state.day}`,
			...(missing.length && { missing }),
			...(missing.some((role) => !covered.has(role)) && { blocked: true }),
		},
	];
}

function searchStops(
	{ career, season, day }: MarketState,
	windows: ReturnType<typeof own>,
): SeasonStop[] {
	if (!windows.some((w) => w.openDay <= day && day <= w.closeDay)) return [];
	return (career.searches?.lists ?? []).flatMap(({ year, until, person }) =>
		year === season.year && until === day
			? [{ kind: "search", id: `${year}/${day}/${person}` }]
			: [],
	);
}

/** What the day itself brings, once it is over: nobody can act before. */
function dayStops(
	state: MarketState,
	windows: ReturnType<typeof own>,
	next: number | undefined,
) {
	const { dayLog, season } = state.career.season;
	if (dayLog || season?.pending) return [];
	const { day } = state;
	const talks = openTalks(state);
	return [
		...searchStops(state, windows),
		...(windows.some(({ openDay }) => openDay === day)
			? [{ kind: "opens" as const, id: `${day}` }]
			: []),
		...(next === undefined ? [] : lapsing(state, talks, next)),
		...(windows.some(({ closeDay }) => closeDay === day)
			? lastDayStop(state, talks)
			: []),
	];
}

/**
 * Every stop of the user's today, with `next` the next day of the season; none
 * for whoever has no club.
 */
export function marketStops(
	state: CareerState,
	next: number | undefined,
): SeasonStop[] {
	const market = clubMarket(state);
	if (!market) return [];
	return [...offerStops(market), ...dayStops(market, own(market), next)];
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
