import core from "./stryker.config.json" with { type: "json" };

export default {
	...core,
	vitest: { configFile: "config/vitest.stryker-persistence.config.ts" },
	mutate: ["packages/persistence/**/*.ts", "!packages/persistence/test/**"],
	reporters: [...core.reporters, "json"],
	htmlReporter: { fileName: "reports/mutation/persistence.html" },
	jsonReporter: { fileName: "reports/mutation/persistence.json" },
};
