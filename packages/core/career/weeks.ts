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

/** The season and the week that the facts folded so far have reached. */
interface Reached {
	readonly year: number | null;
	readonly week?: number | undefined;
}

/**
 * The weeks that `facts` start, after those `from` counts, and the last one.
 * The first fact with a day of a week starts it: every one from there on is
 * of that week. Without a career there are none.
 */
export function foldWeeks(facts: readonly Fact[], from: Reached | null) {
	const weeks: CareerWeek[] = [];
	let reached = from;
	for (const { type, position, day, year } of facts) {
		if (type === "career.created") reached = { year: null };
		if (!reached) continue;
		const isNew = type === "season.created";
		if (isNew) reached = { year: Number(year), week: 0 };
		if (reached.year === null) continue;
		const week = typeof day === "number" ? weekOf(reached.year, day) : 0;
		if (!isNew && week <= (reached.week ?? 0)) continue;
		reached = { year: reached.year, week };
		weeks.push({ year: reached.year as number, week, position });
	}
	return { weeks, week: reached?.week };
}
