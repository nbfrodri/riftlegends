import { daysInYear, stageDays } from "../competition/calendar-windows";
import type { RunningSeason } from "../competition/handlers";
import { max, min } from "../math/int";

/**
 * The first and the last day `league` can play in `year`: the formats are the
 * same all the career. Without such a league, no day is between them.
 */
export function leagueDays(
	{ formats }: Pick<RunningSeason, "formats">,
	league: string | undefined,
	year: number,
) {
	const windows = (formats.find(({ id }) => id === league)?.stages ?? []).map(
		({ window }) => stageDays(window, year),
	);
	return {
		first: windows
			.map(({ startDay }) => startDay)
			.reduce(min, daysInYear(year)),
		last: windows.map(({ endDay }) => endDay - 1).reduce(max, -1),
	};
}
