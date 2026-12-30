import { expect, it } from "vitest";
import {
	quickYear,
	type RunningSeason,
} from "../competition/quick-season.fixtures";
import { seasonWindows } from "./market-calendar";
import { lastSplitOf } from "./request-thresholds";

// Two years whose tiebreakers take the final of the CBLOL Cup past the weeks
// of its format (#2246): the market waits for it.

const FINAL = "cup-playoffs";

it.each([
	[2027, 110, 62],
	[2035, 315, 66],
])(
	"no window opens with a final to play (%i, results %i)",
	{
		timeout: 120_000,
	},
	(year, results, final) => {
		const days = quickYear(42, results, { year });
		const end = days.at(-1) as RunningSeason;
		const cup = [...end.records.values()].filter(
			({ competition, stage }) => competition === "CBLOL" && stage === FINAL,
		);
		expect(cup.map(({ day }) => day)).toContain(final);
		for (const { league, openDay, closeDay } of seasonWindows(end))
			for (const { competition, day } of end.records.values())
				if (competition === league)
					expect([league, day >= openDay && day <= closeDay]).toEqual([
						league,
						false,
					]);

		// Its day was known before the format's end, so no window opens and closes.
		const openings = (season: RunningSeason, day: number) =>
			seasonWindows(season).filter(({ openDay }) => openDay <= day);
		for (const [index, season] of days.entries()) {
			const day = days[index + 1]?.records.size
				? [...season.records.values()].at(-1)?.day
				: undefined;
			if (day !== undefined)
				expect(openings(season, day)).toEqual(openings(end, day));
		}

		const [finalist = ""] = cup.at(-1)?.teams ?? [];
		const seriesBy = (day: number) =>
			lastSplitOf(end, finalist, day)("nobody").series;
		expect([seriesBy(final), seriesBy(final + 1) > 0]).toEqual([0, true]);
	},
);
