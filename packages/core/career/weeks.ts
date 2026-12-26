import { DAYS_PER_WEEK } from "../competition/calendar-windows";
import { idiv } from "../math/int";
import type { Fact } from "../server/dispatcher";

// The weeks of a season, from Monday to Sunday, as the world ranking (plan 51)
// and the news (plan 22) count them.

/** Days since Monday on 1 January. That of the year 1 was a Monday. */
function openingWeekday(year: number) {
	const y = year - 1;
	return (y + idiv(y, 4) - idiv(y, 100) + idiv(y, 400)) % DAYS_PER_WEEK;
}

/**
 * The week of season day `day`: the Mondays since 1 January, which is day 0.
 * The preseason, whose days are negative, goes with the opening week.
 */
export const weekOf = (year: number, day: number) =>
	idiv(day + openingWeekday(year), DAYS_PER_WEEK);

/** The Monday a week starts on, as a day of the season. */
export const mondayOf = (year: number, week: number) =>
	week * DAYS_PER_WEEK - openingWeekday(year);

/** A week the career has reached, and its first fact. */
export interface CareerWeek {
	readonly year: number;
	readonly week: number;
	readonly position: number;
}

/**
 * The week `fact` starts, if any, in a season that has reached `week`. The
 * first fact with a day of it does: every one from there on is of that week.
 */
export function weekStarted(
	{ type, position, day }: Fact,
	year: number | null,
	reached: number | undefined,
): CareerWeek | undefined {
	if (year === null) return undefined;
	if (type === "season.created") return { year, week: 0, position };
	if (typeof day !== "number") return undefined;
	const week = weekOf(year, day);
	return week > (reached ?? 0) ? { year, week, position } : undefined;
}
