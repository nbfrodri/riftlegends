import core from "./stryker.config.json" with { type: "json" };

export default {
	...core,
	vitest: { configFile: "config/vitest.stryker-core-host.config.ts" },
	mutate: [
		"apps/desktop/src/core-host/**/*.ts",
		"!apps/desktop/src/core-host/**/*.test.ts",
		"!apps/desktop/src/core-host/**/*.fixtures.ts",
	],
	reporters: [...core.reporters, "json"],
	htmlReporter: { fileName: "reports/mutation/core-host.html" },
	jsonReporter: { fileName: "reports/mutation/core-host.json" },
};
