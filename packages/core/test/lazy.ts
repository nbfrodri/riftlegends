/**
 * Builds a fixture on first use and keeps it for the rest of the file. Fixtures that play games go through it
 * instead of being built when the file or its `describe` loads: Stryker can only tie the code a test runs to
 * that test when it runs inside the test (#650).
 */
export const lazy = <T>(build: () => T): (() => T) => {
	let built: { readonly value: T } | undefined;
	return () => {
		built ??= { value: build() };
		return built.value;
	};
};

/**
 * Suite options for tests that may be the first to build a fixture of many games. The build used to run while
 * the file loaded, outside any test time limit; this keeps it out of the default 5 s limit of a single test.
 * It matches the limit of vitest.stryker.config.ts, which an explicit suite limit would otherwise override.
 */
export const BUILDS_GAMES = { timeout: 60_000 } as const;
