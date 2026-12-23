import type { Competition, LeagueRules } from "@rift-legends/contracts";
import {
	DAYS_PER_WEEK,
	daysInYear,
	stageDays,
} from "../competition/calendar-windows";
import { splitsOf } from "../competition/stage-model";
import { idiv, max, min } from "../math/int";

/** Both dates are playable, relative to January 1 of the incoming season. */
export interface TransferWindow {
	readonly league: string;
	readonly kind: "offseason" | "between-splits";
	readonly openDay: number;
	readonly closeDay: number;
}

interface LeagueSeason extends Pick<LeagueRules, "rosterLockDays"> {
	readonly league: Competition;
	readonly year: number;
	/** Relative to January 1 of the previous season. */
	readonly previousFinalDay: number;
}

function offseasonStart(year: number, previousFinalDay: number) {
	const previous = year - 1;
	// Gregorian January 1, Monday = 0. Each completed year shifts it by
	// one weekday, plus another for each leap year.
	const leaps = idiv(previous, 4) - idiv(previous, 100) + idiv(previous, 400);
	const januaryFirst = (previous + leaps) % DAYS_PER_WEEK;
	// The third Tuesday is the first Tuesday on or after November 15.
	const november15 = -(16 + 31);
	const tuesday = 1;
	const offset = (tuesday - januaryFirst - november15) % DAYS_PER_WEEK;
	return max(november15 + offset, previousFinalDay + 1 - daysInYear(previous));
}

export function windowsForLeague({
	year,
	previousFinalDay,
	league,
	rosterLockDays,
}: LeagueSeason): readonly TransferWindow[] {
	if (league.kind !== "league") return [];
	const windows: TransferWindow[] = [];
	let openDay = offseasonStart(year, previousFinalDay);
	// By date: parallel stages can be listed in any order, whatever their split.
	const splits = splitsOf(league)
		.map(([, stages]) => {
			const days = stages.map((stage) => stageDays(stage.window, year));
			return {
				start: days.map((d) => d.startDay).reduce(min),
				end: days.map((d) => d.endDay).reduce(max),
			};
		})
		.sort((a, b) => a.start - b.start);
	for (const [index, { start, end }] of splits.entries()) {
		const closeDay = start - rosterLockDays;
		// A gap entirely consumed by the lock has no market (W1).
		if (openDay < closeDay || (index === 0 && openDay === closeDay)) {
			windows.push({
				league: league.id,
				kind: index === 0 ? "offseason" : "between-splits",
				openDay,
				closeDay,
			});
		}
		openDay = max(openDay, end);
	}
	return windows;
}

export type MarketAction = "sign" | "transfer" | "buyout" | "release" | "renew";

/** One entry per confirmed team and ongoing international, across all stages. */
interface InternationalParticipation {
	readonly competition: string;
	readonly team: string;
	readonly firstSeriesDay: number;
	readonly eliminated: boolean;
}

interface MarketContext {
	readonly team: string;
	readonly day: number;
	readonly rules: Pick<LeagueRules, "league" | "rosterLockDays">;
	readonly windows: readonly TransferWindow[];
	readonly internationals: readonly InternationalParticipation[];
}

/** The international that locks the roster of `team` on `day`, if any (W3). */
export const rosterLock = ({
	team,
	day,
	rules,
	internationals,
}: Omit<MarketContext, "windows">) =>
	internationals.find(
		(entry) =>
			entry.team === team &&
			!entry.eliminated &&
			day >= entry.firstSeriesDay - rules.rosterLockDays,
	);

/** Checks one club. A renewal leaves its roster unchanged. */
export function marketPermission(
	action: MarketAction,
	{ windows, ...club }: MarketContext,
): { ok: true } | { ok: false; code: "window-closed" } {
	if (action === "renew") return { ok: true };
	const { day, rules } = club;
	const open = windows.some(
		(w) => w.league === rules.league && w.openDay <= day && day <= w.closeDay,
	);
	return open && !rosterLock(club)
		? { ok: true }
		: { ok: false, code: "window-closed" };
}

/** Evaluate only unanswered offers after the last round of the day. */
export function pendingOfferAtDayEnd(window: TransferWindow, day: number) {
	return day === window.closeDay ? "expired" : undefined;
}
