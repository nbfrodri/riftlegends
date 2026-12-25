import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { careerFolder, playCareer } from "./career.fixtures";

// Plan 13, P2 (#729): closing a career at any point and reopening it with
// `career.load` gives the same facts and the same saved file as playing on
// without closing. The fictional season to its end, in batches of two series
// a day and with the user's series drafted command by command.

const hosts = careerFolder();

describe("a career closed and reopened at random points (P2)", () => {
	it("plays the season as if it had never closed", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 0, max: 2 ** 32 - 1 }),
				fc.array(fc.boolean(), { minLength: 1, maxLength: 12 }),
				(seed, pattern) => {
					const reference = playCareer(hosts, {
						seed,
						done: () => false,
						close: () => false,
					});
					// The pattern of closes, plus the first point mid-day and the
					// first one in the user's series.
					const first = { midDay: true, midSeries: true };
					const reopened = playCareer(hosts, {
						seed,
						done: () => false,
						close: ({ commands, midDay, midSeries }) => {
							const forced =
								(midDay && first.midDay) || (midSeries && first.midSeries);
							if (midDay) first.midDay = false;
							if (midSeries) first.midSeries = false;
							return forced || pattern[commands % pattern.length] === true;
						},
					});
					expect(reopened.closes.midDay).toBeGreaterThan(0);
					expect(reopened.closes.midSeries).toBeGreaterThan(0);
					expect(reopened.facts).toEqual(reference.facts);
					expect(reopened.saved()).toEqual(reference.saved());
				},
			),
			{ numRuns: 4, examples: [[2407564348, [true, true, false, false]]] },
		);
	}, 600_000);
});
