import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Used only by Stryker: runs the `core` tests alone. Instrumented code is slower, so
// the heavy statistical tests need a longer per-test timeout than in `vitest.config.ts`.
export default defineConfig({
	// The desktop tests reach the core through the workspace symlink in apps/desktop/node_modules, which
	// Stryker links back to the real repository and so bypasses the instrumented copy in its sandbox.
	// Aliasing to this file's own directory keeps them on the instrumented sources.
	resolve: {
		alias: {
			"@rift-legends/core": fileURLToPath(
				new URL("./packages/core/index.ts", import.meta.url),
			),
		},
	},
	test: {
		name: "core",
		include: [
			"packages/core/**/*.test.ts",
			// The competition engine (season, tournament, views) is exercised through the host dispatcher, so
			// its behavioural tests live in the desktop core-host. Without them every competition mutant is
			// reported as having no coverage.
			"apps/desktop/src/core-host/season*.test.ts",
			"apps/desktop/src/core-host/tournament.test.ts",
		],
		exclude: [
			// Monte Carlo calibration (K bands) replays thousands of games per test: under instrumentation each
			// mutant would take minutes. Their support sources stay in `mutate` and count as not covered, so the
			// score never looks better for leaving these tests out. The tests keep running in `pnpm test`.
			"packages/core/match/calibration/**",
			"packages/core/calibration/**",
			// F13 and K4 are Monte Carlo bands too, with their own 15 s limit.
			"packages/core/match/risk.test.ts",
			// Benchmark, not a behaviour test.
			"**/*.bench.test.ts",
			// Replays days of the real season: competition mutants timed out there (884 of 4,472). The
			// season engine keeps its behavioural tests in the other season*.test.ts files.
			"apps/desktop/src/core-host/season-replay.test.ts",
		],
		// Under perTest coverage every statement is counted, so search-heavy tests (the bracket draw's SO8 takes 1 s
		// plain) run 25 times slower or more. This limit only applies to Stryker's runs.
		testTimeout: 180_000,
	},
});
