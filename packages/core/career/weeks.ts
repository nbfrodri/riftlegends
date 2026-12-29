import { DAYS_PER_WEEK } from "../competition/calendar-windows";
import { idiv, max } from "../math/int";
import type { Fact } from "../server/dispatcher";

// The weeks of a season, from Monday to Sunday, as the world ranking (plan 51)
// and the news (plan 22) count them.

/** The days from 1 January of the year 1, a Monday, to that of `year`. */
function daysBefore(year: number) {
	const y = year - 1;
	return y * 365 + idiv(y, 4) - idiv(y, 100) + idiv(y, 400);
}

/** Days since Monday on 1 January. */
const openingWeekday = (year: number) => daysBefore(year) % DAYS_PER_WEEK;

/** A season day on the calendar that does not start over: a Monday is day 0. */
export const calendarDay = (year: number, day: number) =>
	daysBefore(year) + day;

/** The week of a `calendarDay`. */
export const calendarWeek = (day: number) => idiv(day, DAYS_PER_WEEK);

/**
 * The week of season day `day`: the Mondays since 1 January, which is day 0.
 * The preseason, whose days are negative, goes with the opening week.
 */
export const weekOf = (year: number, day: number) =>
	max(0, idiv(day + openingWeekday(year), DAYS_PER_WEEK));

/** The Monday a week starts on, as a day of the season. */
export const mondayOf = (year: number, week: number) =>
	week * DAYS_PER_WEEK - openingWeekday(year);

/** A week the career has reached, and its first fact. */
export interface CareerWeek {
	readonly year: number;
	readonly week: number;
	readonly position: number;
}

/** A week and the fact after its last one: its own first, if it has none. */
export interface WeekSpan extends CareerWeek {
	readonly end: number | undefined;
}

/**
 * Every week of `rows`, those with facts, and of the quiet ones between them:
 * from 0 to the last one of each season, and in the last season to before
 * `current`, if it is still being played.
 */
export function everyWeek(
	rows: readonly CareerWeek[],
	current: number | undefined,
): WeekSpan[] {
	return rows.flatMap((row, index) => {
		const next = rows[index + 1];
		const goesOn = next && next.year === row.year;
		const until = goesOn ? next.week : next ? row.week + 1 : (current ?? 0);
		// No fact is saved yet of a quiet week that nothing follows.
		const none = next?.position ?? Number.MAX_SAFE_INTEGER;
		const quiet = Array.from(
			{ length: max(0, until - row.week - 1) },
			(_, passed): WeekSpan => ({
				...{ year: row.year, week: row.week + 1 + passed },
				...{ position: none, end: none },
			}),
		);
		return [{ ...row, end: next?.position }, ...quiet];
	});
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
