import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { daysInYear } from "../competition/calendar-windows";
import { projectFacts } from "./projections";
import { mondayOf, weekOf } from "./weeks";

// Plan 22, «Leer una semana» (#2043): the weeks the news are read by.

describe("the weeks of a season", () => {
	it("start on Monday, also over the end of a year", async () => {
		// 1 January 2026 is a Thursday.
		expect(mondayOf(2026, 0)).toBe(-3);
		await fc.assert(
			fc.property(fc.integer({ min: 2020, max: 2200 }), (year) => {
				const next = daysInYear(year) + mondayOf(year + 1, 0);
				expect((next - mondayOf(year, 0)) % 7).toBe(0);
			}),
		);
	});

	it("have the seven days from their Monday", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 2020, max: 2200 }),
				fc.integer({ min: 0, max: 365 }),
				(year, day) => {
					const passed = day - mondayOf(year, weekOf(year, day));
					expect(passed).toBeGreaterThanOrEqual(0);
					expect(passed).toBeLessThan(7);
				},
			),
		);
	});

	it("start at the first fact of theirs, and the season's at its creation", () => {
		// 1 January 2026 is a Thursday: the first Monday after it is the day 4.
		const facts = [
			{ type: "career.created", team: "forge", seed: 1 },
			{ type: "season.created", year: 2026, competitions: [], teams: [] },
			{ type: "market.transferred", day: -1 },
			{ type: "contract.expired", day: 3 },
			{ type: "contract.expired", day: 4 },
			// Without a day, and of a day already past.
			{ type: "career.objectivesSet" },
			{ type: "contract.expired", day: 2 },
			{ type: "contract.expired", day: 20 },
			{ type: "season.created", year: 2027, competitions: [], teams: [] },
		].map((fact, position) => ({ ...fact, position }));
		expect(projectFacts(null, facts).rows.weeks).toEqual([
			{ year: 2026, week: 0, position: 1 },
			{ year: 2026, week: 1, position: 4 },
			{ year: 2026, week: 3, position: 7 },
			{ year: 2027, week: 0, position: 8 },
		]);
	});
});
