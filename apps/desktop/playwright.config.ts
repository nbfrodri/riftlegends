import { defineConfig } from "@playwright/test";

// Functional E2E. The screenshot tests live in e2e/visual and run through
// playwright.visual.config.ts (`pnpm e2e:visual`), which only works on Linux.
export default defineConfig({
	// Local Linux runs go to a virtual display (#1129).
	globalSetup: "./e2e/virtual-display.ts",
	testDir: "e2e",
	testIgnore: ["visual/**", "readme-shots/**"],
	// Measure S1 on an idle display after the other Electron windows close.
	projects: [
		{
			name: "functional",
			testIgnore: [
				"visual/**",
				"readme-shots/**",
				"**/draft-broadcast.spec.ts",
			],
		},
		{
			name: "broadcast",
			testMatch: "**/draft-broadcast.spec.ts",
			dependencies: ["functional"],
		},
	],
});
