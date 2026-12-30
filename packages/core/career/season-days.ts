import type { SavedSearches } from "@rift-legends/contracts";
import type { RunningSeason, SeasonSession } from "../competition/handlers";
import { nextSlot, projectSchedule } from "../competition/season-views";
import { max, min } from "../math/int";
import type { CommandHandler, Emitted } from "../server/dispatcher";
import { marketDays, seasonWindows } from "./market-calendar";

// The days a career goes through (plan 17, W6 and W7; #1741): those with
// series and, between them, each day of the market, on which it rests before
// the round so the user can act. A new season opens in November of the year
// before, on negative days: day 0 is 1 January.

/** The eve of 1 January, on which the first season of a career starts. */
export const FIRST_DAY = -1;

type Days = Pick<SeasonSession, "season" | "dayLog">;

const lastPlayed = ({ playedDays }: RunningSeason) =>
	playedDays.size ? [...playedDays.values()].reduce(max) : undefined;

/** The season day a command has reached, or none if none has. */
export function lastDayOf({ season, dayLog }: Days) {
	if (dayLog) return dayLog.day;
	const played = season && lastPlayed(season);
	const rested = season?.reached;
	if (played === undefined || rested === undefined) return played ?? rested;
	return max(played, rested);
}

/** Whether no series of the season has been played yet, on whatever day. */
export const isPreseason = ({ season, dayLog }: Days) =>
	season !== undefined && !dayLog && season.playedDays.size === 0;

/** The day of the last series still to play; none once the season is over. */
export const lastSeriesDay = (season: RunningSeason) =>
	projectSchedule(season)
		.filter(({ status }) => status !== "played")
		.at(-1)?.day;

/**
 * The next series, market round or search return. A half-played day stays
 * current. There are no more days once the season is over.
 */
export function nextDay(session: Days, searches?: SavedSearches) {
	const { season, dayLog } = session;
	const series = season && nextSlot(season)?.day;
	if (series === undefined || dayLog || season?.pending) return series;
	const from = (lastDayOf(session) ?? FIRST_DAY) + 1;
	const [market] = marketDays(
		seasonWindows(season as RunningSeason),
		from,
		series,
	);
	let next = market ?? series;
	for (const { until } of searches?.running ?? [])
		if (from <= until) next = min(next, until);
	return next;
}

/**
 * The day without a series left to play the career is on: the one it rests on
 * or, with a market day next, the last it played. None while the next series
 * gives the date.
 */
export function idleOn(session: Days, next = nextDay(session)) {
	const { season, dayLog } = session;
	if (!season || dayLog || season.pending || next === undefined)
		return undefined;
	const last = lastDayOf(session);
	const rests = season.reached !== undefined && season.reached === last;
	// Nothing reached yet: it is shown on 1 January, as it is saved.
	return rests || nextSlot(season)?.day !== next ? (last ?? 0) : undefined;
}

/** The season resting on `day`, and the fact that keeps it. */
export const restOn = (season: RunningSeason, day: number) => ({
	season: { ...season, reached: day },
	facts: [{ type: "career.dayReached", day }] satisfies Emitted[],
});

/** `season.playDay` that rests for a market round or report without series. */
export const orRest =
	<P extends { readonly day: number }>(
		playDay: CommandHandler<SeasonSession, P>,
	): CommandHandler<SeasonSession, P> =>
	(session, payload) => {
		const { season } = session;
		// afterMarket already checked the next day, including search returns.
		const series = season && nextSlot(season)?.day;
		if (!season || series === undefined || series === payload.day)
			return playDay(session, payload);
		const { facts, ...rested } = restOn(season, payload.day);
		return { ok: true, state: { ...session, ...rested }, facts };
	};

/** The new season on the day its offseason opens, the first of any league. */
export function openOffseason(season: RunningSeason) {
	const days = seasonWindows(season).map(({ openDay }) => openDay);
	return days.length ? restOn(season, days.reduce(min)) : { season, facts: [] };
}
