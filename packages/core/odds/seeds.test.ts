import { describe, expect, test } from "vitest";
import { int, pick } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { ODDS_SAMPLES, oddsSeeds } from "./seeds";

const key = {
	series: "lck/regular/w1-3",
	game: 1,
	moment: "beforeDraft",
} as const;

// Consecutive fixtures of a stage: their ids differ only in the last characters.
const SERIES = Array.from({ length: 300 }, (_, i) => `lck/regular/w1-${i}`);
const estimates = SERIES.map((series) => oddsSeeds({ ...key, series }));

/** The first draws a sampled series makes from its seed, by who makes them. */
const FIRST_DRAWS = {
	"the seed itself": (seed: number) => seed,
	"game-1 priority": (seed: number) => deriveSeed(seed, SCOPES.draft, 0),
	"side choice": (seed: number) => deriveSeed(seed, SCOPES.side, 1, 0),
	"first ban": (seed: number) => deriveSeed(seed, SCOPES.ai, 1, 0),
	"match of game 1": (seed: number) => deriveSeed(seed, SCOPES.match, 1, 0, 0),
	drakes: (seed: number) => deriveSeed(seed, SCOPES.matchDrakes, 1),
};

describe("oddsSeeds", () => {
	test("W2: gives one repeatable uint32 seed per sample", () => {
		const seeds = oddsSeeds(key);
		expect(seeds).toHaveLength(ODDS_SAMPLES);
		expect(oddsSeeds(key)).toEqual(seeds);
		expect(new Set(seeds).size).toBe(ODDS_SAMPLES);
		for (const seed of seeds) {
			expect(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff).toBe(
				true,
			);
		}
	});

	test("W2: another series, game or moment has other seeds", () => {
		const all = [
			key,
			{ ...key, series: "lck/regular/w1-4" },
			{ ...key, game: 2 },
			{ ...key, moment: "afterDraft" as const },
		].flatMap(oddsSeeds);
		expect(new Set(all).size).toBe(4 * ODDS_SAMPLES);
	});

	// Every sample has to be a series of its own, not the last one again (#1927).
	// Both bounds are five standard errors of independent draws, squared.
	describe.each(Object.entries(FIRST_DRAWS))(
		"the first draw of %s",
		(_, of) => {
			test.each([1, 2, 3])("is independent %i samples later", (lag) => {
				let pairs = 0;
				let changes = 0;
				let covariance = 0;
				for (const seeds of estimates) {
					const coins = seeds.map((seed) => pick(createRng(of(seed)), [0, 1]));
					const tenths = seeds.map((seed) => int(createRng(of(seed)), 0, 9));
					for (let i = lag; i < seeds.length; i++) {
						pairs++;
						changes += Number(coins[i] !== coins[i - lag]);
						covariance +=
							((tenths[i] as number) - 4.5) *
							((tenths[i - lag] as number) - 4.5);
					}
				}
				const bound = 5 ** 2 / pairs;
				// A coin changes half of the time, with a deviation of a half.
				expect((changes / pairs - 0.5) ** 2).toBeLessThan(bound / 4);
				// 8.25 is the variance of an integer from 0 to 9.
				expect((covariance / pairs / 8.25) ** 2).toBeLessThan(bound);
			});
		},
	);
});
