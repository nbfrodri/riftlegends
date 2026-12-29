import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Fact } from "../career.fixtures";
import { pressContinue } from "../continue.fixtures";
import { type AskedGame, askedCareer, dilemmaOf, ROWS } from "./cycle.fixtures";

// Whole seasons of a user who only presses «Continuar» (plan 55, S7 and K3;
// #2087): from the offseason in November, through a gap between splits of a
// week or less, to a final in the weekend of its semifinal.

const rows = ROWS.map((row) => ({ ...row, neverRests: true as const }));

const calendars = fc.record({
	seed: fc.integer({ min: 1, max: 1000 }),
	level: fc.constantFrom(0, 50, 100),
	weeks: fc.record({
		regular: fc.integer({ min: 3, max: 5 }),
		gap: fc.integer({ min: 0, max: 2 }),
		playoffs: fc.integer({ min: 1, max: 2 }),
	}),
});

interface Stop {
	readonly told: readonly Fact[];
	readonly stops: unknown;
	/** What the user has in front of them there. */
	readonly asks: string | undefined;
}

/** From stop to stop until the end of the second season. */
function playOn(game: AskedGame, maxSeries?: () => number): Stop[] {
	const seen: Stop[] = [];
	const stop = (told: readonly Fact[], stops: unknown = []) =>
		seen.push({ told, stops, asks: dilemmaOf(game)?.id });
	for (;;) {
		const { season } = game.season() ?? {};
		const { day } = game.query("season.overview", {});
		if (day === null && season?.year === 2027) return seen;
		if (season?.pending)
			stop(game.send("season.simulateSeries", { series: season.pending }));
		else if (day === null) stop(game.send("career.nextSeason", {}));
		else {
			const { facts, stops } = pressContinue(game, {
				...(maxSeries && { maxSeries }),
			});
			stop(facts, stops);
		}
	}
}

const ofDilemmas = ({ type }: Fact) => type.startsWith("dilemma.");
const bare = (facts: readonly Fact[]) =>
	facts
		.filter((fact) => !ofDilemmas(fact))
		.map(({ position: _, ...fact }) => fact);

describe("a season of «Continuar»", () => {
	it("S7: nothing lapses before the user has seen it", async () => {
		const lapsed = new Set<string>();
		await fc.assert(
			fc.property(calendars, (calendar) => {
				const game = askedCareer({ rows, sacking: false, ...calendar });
				const seen = new Set<unknown>();
				for (const { told, asks } of playOn(game)) {
					for (const fact of told)
						if (fact.type === "dilemma.answered") {
							expect(seen).toContain(fact.id);
							lapsed.add(String(fact.id));
						}
					seen.add(asks);
				}
			}),
			{ numRuns: 12 },
		);
		// Some of them came in the offseason and some in the season.
		const days = [...lapsed].map((id) => /-20\d\d-(-?\d+)-/.exec(id)?.[1]);
		expect(days.some((day) => Number(day) < 0)).toBe(true);
		expect(days.some((day) => Number(day) > 0)).toBe(true);
	}, 120_000);

	it("K3: stops at the same places and tells the same, in any batches", async () => {
		await fc.assert(
			fc.property(
				calendars,
				fc.array(fc.integer({ min: 1, max: 9 }), { minLength: 1 }),
				(calendar, sizes) => {
					const setup = { sacking: false, ...calendar };
					const whole = playOn(askedCareer({ rows, ...setup }));
					let turn = 0;
					const batches = playOn(
						askedCareer({ rows, ...setup }),
						() => sizes[turn++ % sizes.length] ?? 1,
					);
					expect(batches).toEqual(whole);
					// Whoever says nothing plays the career without decisions (R2).
					const silent = playOn(askedCareer({ rows: [], ...setup }));
					const played = (all: readonly Stop[]) =>
						all.map(({ told, stops }) => ({ told: bare(told), stops }));
					expect(played(whole)).toEqual(played(silent));
					expect(whole.flatMap(({ told }) => told).some(ofDilemmas)).toBe(true);
				},
			),
			{ numRuns: 4 },
		);
	}, 120_000);
});
