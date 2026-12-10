import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		include: [
			"apps/desktop/src/core-host/**/*.test.ts",
			"apps/desktop/test/core-host.test.ts",
		],
		exclude: [
			"**/*.bench.test.ts",
			// This property replays whole seasons and still runs in pnpm test.
			"apps/desktop/src/core-host/career-reopen.test.ts",
		],
		// Match the regular desktop suite, which writes real career files.
		testTimeout: 20_000,
	},
});
