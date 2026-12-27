import type { RunningSeason, SeasonSession } from "../competition/handlers";
import { nextSlot } from "../competition/season-views";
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

/**
 * The next day the season plays: a market day without series, or that of the
 * next series, which one half played still is. None once the season is over.
 */
export function nextDay(session: Days) {
	const { season, dayLog } = session;
	const series = season && nextSlot(season)?.day;
	if (series === undefined || dayLog || season?.pending) return series;
	const from = (lastDayOf(session) ?? FIRST_DAY) + 1;
	const [market] = marketDays(
		seasonWindows(season as RunningSeason),
		from,
		series,
	);
	return market ?? series;
}

/**
 * The day without a series left to play the career is on: the one it rests on
 * or, with a market day next, the last it played. None while the next series
 * gives the date.
 */
export function idleOn(session: Days) {
	const { season, dayLog } = session;
	const next = nextDay(session);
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

/** `season.playDay` that rests on a day of the market when it has no series. */
export const orRest =
	<P extends { readonly day: number }>(
		playDay: CommandHandler<SeasonSession, P>,
	): CommandHandler<SeasonSession, P> =>
	(session, payload) => {
		const { season } = session;
		const rests =
			nextDay(session) === payload.day &&
			(season && nextSlot(season))?.day !== payload.day;
		if (!season || !rests) return playDay(session, payload);
		const { facts, ...rested } = restOn(season, payload.day);
		return { ok: true, state: { ...session, ...rested }, facts };
	};

/** The new season on the day its offseason opens, the first of any league. */
export function openOffseason(season: RunningSeason) {
	const days = seasonWindows(season).map(({ openDay }) => openDay);
	return days.length ? restOn(season, days.reduce(min)) : { season, facts: [] };
}
