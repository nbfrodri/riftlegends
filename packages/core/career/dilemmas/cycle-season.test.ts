import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Fact } from "../career.fixtures";
import { pressContinue } from "../continue.fixtures";
import {
	type AskedGame,
	answer,
	askedBy,
	askedCareer,
	dilemmaOf,
	openOf,
	ROWS,
	settledIn,
} from "./cycle.fixtures";
import type { Option } from "./shape";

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
function playOn(
	game: AskedGame,
	maxSeries?: () => number,
	choose?: (game: AskedGame) => void,
): Stop[] {
	const seen: Stop[] = [];
	const stop = (told: readonly Fact[], stops: unknown = []) => {
		seen.push({ told, stops, asks: dilemmaOf(game)?.id });
		if (dilemmaOf(game)) choose?.(game);
	};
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

/** Rows that leave something pending, whatever the user chooses. */
const wordsFor = (promise: "place" | "noSignings"): readonly Option[] => [
	{
		id: "word",
		later: {
			promise: { kind: promise },
			kept: [{ kind: "transfers", share: 200, season: "next" }],
			broken: [{ kind: "transfers", share: -200, season: "next" }],
		},
	},
	{
		id: "bet",
		later: { bet: "final", stake: { kind: "transfers", share: 300 } },
	},
	{ id: "nothing" },
];
const pledges = [
	askedBy("objectiveMet", { options: wordsFor("noSignings") }),
	askedBy("objectiveMissed", {
		family: "staff",
		options: wordsFor("noSignings"),
	}),
	askedBy("preseason", { family: "manager", options: wordsFor("place") }),
].map((row) => ({ ...row, neverRests: true as const }));

/** What a career that always answers the same ends up settling. */
const SETTLED = [
	["word", ["kept"]],
	["bet", ["won", "lost"]],
] as const;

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

	it.each(SETTLED)(
		"P1, P4: settles each %s once, two at most, in any batches",
		async (wanted, expected) => {
			const outcomes = new Set<unknown>();
			await fc.assert(
				fc.property(
					calendars,
					fc.array(fc.integer({ min: 1, max: 9 }), { minLength: 1 }),
					(calendar, sizes) => {
						const play = (maxSeries?: () => number) => {
							const game = askedCareer({
								...{ rows: pledges, sacking: false },
								...calendar,
							});
							const given: string[] = [];
							const stops = playOn(game, maxSeries, () => {
								const { id, options } = openOf(game);
								const [first] = options;
								answer(
									game,
									options.some((option) => option.id === wanted)
										? wanted
										: (first?.id ?? null),
								);
								const open = game.query("career.promises", {});
								expect(open.length).toBeLessThanOrEqual(2);
								given.push(id);
							});
							return { game, given, stops };
						};
						const whole = play();
						let turn = 0;
						const batches = play(() => sizes[turn++ % sizes.length] ?? 1);
						expect(batches.stops).toEqual(whole.stops);
						const { game, given } = whole;
						const settled = settledIn(game.told);
						const ids = settled.map(({ id }) => id);
						expect(new Set(ids).size).toBe(ids.length);
						const open = game.query("career.promises", {}) as unknown as {
							dilemma: string;
						}[];
						const pending = open.map(({ dilemma }) => dilemma);
						expect(
							[...ids, ...pending].every((id) => given.includes(`${id}`)),
						).toBe(true);
						for (const { outcome } of settled) outcomes.add(outcome);
					},
				),
				{ numRuns: 3 },
			);
			expect(expected.some((outcome) => outcomes.has(outcome))).toBe(true);
		},
		120_000,
	);
});
