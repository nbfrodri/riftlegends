import { describe, expect, it } from "vitest";
import {
	careerAt,
	closing,
	fileOf,
	inPositions,
	LEAGUE,
	moved,
	newsOf,
	type opened,
	opening,
	over,
	series,
	YEAR,
} from "./news.fixtures";

// Plan 22 (#2234): a week without series says when play returns, and in what.

const PAIR = ["shoal", "breakwater"] as [string, string];

/** The career on day 25, whose season has only `days`, each of a competition. */
function planned(...days: readonly (readonly [string, number])[]) {
	const career = careerAt(25);
	const { season } = career.season;
	if (!season) throw new Error("no season");
	const leagues = new Set([...season.graph.leagues, "LCK"]);
	const graph = { ...season.graph, leagues };
	const calendar = days.map(([competition, day]) => ({
		...{ ref: { competition, stage: "regular" }, startDay: 0, endDay: 300 },
		series: [{ id: JSON.stringify([competition, "regular", "a"]), day }],
	}));
	return {
		...career,
		season: { ...career.season, season: { ...season, calendar, graph } },
	} as unknown as typeof opened;
}

const resumesIn = (
	career: typeof opened,
	told: readonly object[],
	at = { year: YEAR, week: 2 },
) =>
	newsOf(career, fileOf(inPositions([...opening, ...told] as never)), at)
		?.resumes;

describe("a week without series", () => {
	it("says the next day of series of the calendar", () => {
		// The week goes from day 11 to day 17.
		const career = planned([LEAGUE, 4], [LEAGUE, 47], ["msi", 40]);
		expect(resumesIn(career, [])).toEqual({ competition: "msi", day: 40 });
		expect(resumesIn(career, [moved("shoal-top", {})])).toEqual({
			...{ competition: "msi", day: 40 },
		});
		expect(resumesIn(planned([LEAGUE, 18]), [])).toEqual({
			...{ competition: LEAGUE, day: 18 },
		});
	});

	it("names the user's league first, and then an international", () => {
		const others = [
			["LCK", 40],
			["msi", 40],
		] as const;
		expect(resumesIn(planned(...others, [LEAGUE, 40]), [])).toMatchObject({
			competition: LEAGUE,
		});
		expect(resumesIn(planned(...others), [])?.competition).toBe("msi");
	});

	it("is only one in which nothing was played", () => {
		const played = series(PAIR, [2, 0]);
		expect(resumesIn(planned([LEAGUE, 40]), [played])).toBeNull();
		expect(resumesIn(planned(), [moved("shoal-top", {})])).toBeNull();
	});

	it("reads those of an earlier season from what was played", () => {
		const next = {
			...over,
			season: {
				...over.season,
				season: { ...over.season.season, year: YEAR + 1 },
			},
		} as unknown as typeof opened;
		const told = [
			moved("shoal-top", {}),
			moved("shoal-mid", { day: 20 }),
			{ ...series(PAIR, [2, 0], 33), competition: "msi" },
			series(PAIR, [2, 0], 34),
			closing,
			series(PAIR, [2, 0], 5),
		];
		expect(resumesIn(next, told)).toEqual({ competition: "msi", day: 33 });
	});
});
