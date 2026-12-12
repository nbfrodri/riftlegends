import { defineConfig } from "vitest/config";

// Used only by Stryker: runs the `core` tests alone. Instrumented code is slower, so
// the heavy statistical tests need a longer per-test timeout than in `vitest.config.ts`.
export default defineConfig({
	test: {
		name: "core",
		// The competition engine's behavioural tests (season, tournament, views) live in the core too (#656).
		include: ["packages/core/**/*.test.ts"],
		exclude: [
			// Monte Carlo calibration (K bands) replays thousands of games per test: under instrumentation each
			// mutant would take minutes. The other calibration tests are unit tests of the support code and stay
			// in (#1420): nothing is excluded from `mutate`, so uncovered support code lowers the score.
			"packages/core/match/calibration/calibration.test.ts",
			"packages/core/match/calibration/pentakills.test.ts",
			// F13 and K4 are Monte Carlo bands too, with their own 15 s limit.
			"packages/core/match/risk.test.ts",
			// Checks the shard globs against the files on disk; says nothing about the mutants.
			"packages/core/test/mutation-shards.test.ts",
			// Benchmark, not a behaviour test.
			"**/*.bench.test.ts",
			// Replays days of the real season: competition mutants timed out there (884 of 4,472). The
			// season engine keeps its behavioural tests in the other season*.test.ts files.
			"packages/core/competition/season-replay.test.ts",
			// Plays a full real year. The career objective tests still cover the board in Stryker,
			// and pnpm test runs this replay with the slow project.
			"packages/core/career/objectives-real.test.ts",
		],
		// Under perTest coverage every statement is counted, so search-heavy tests (the bracket draw's SO8 takes 1 s
		// plain) run 25 times slower or more. This limit only applies to Stryker's runs.
		testTimeout: 180_000,
	},
});
