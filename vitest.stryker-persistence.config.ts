import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		include: ["packages/persistence/**/*.test.ts"],
		exclude: [
			"**/*.bench.test.ts",
			// These properties copy the database at every write and still run in pnpm test.
			"packages/persistence/test/crash.test.ts",
			"packages/persistence/test/crash-migrate.test.ts",
			// This guard checks source syntax, independent of runtime behavior.
			"packages/persistence/test/no-type-assertions.test.ts",
		],
	},
});
