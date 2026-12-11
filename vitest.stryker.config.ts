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
			// mutant would take minutes. Their support sources stay in `mutate` and count as not covered, so the
			// score never looks better for leaving these tests out. The tests keep running in `pnpm test`.
			"packages/core/match/calibration/**",
			"packages/core/calibration/**",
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
