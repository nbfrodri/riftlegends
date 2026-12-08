import { defineConfig } from "@playwright/test";

// README screenshots with the real content (#1177). They carry Riot assets,
// so they are saved outside the repo: see e2e/readme-shots/README.md.
export default defineConfig({
	// Local Linux runs go to a virtual display (#1129).
	globalSetup: "./e2e/virtual-display.ts",
	testDir: "e2e/readme-shots",
	timeout: 600_000,
	workers: 1,
});
