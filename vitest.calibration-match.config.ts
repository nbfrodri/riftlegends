import { defineConfig } from "vitest/config";

export default defineConfig({
	test: { include: ["packages/core/test/calibrate-{match,duel}.script.ts"] },
});
