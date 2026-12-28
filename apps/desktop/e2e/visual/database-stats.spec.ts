import { compareFour, teamLeaders } from "../database-stats-flow";
import { expect, test } from "../fixtures";
import { captureScreen } from "./capture";

test.skip(process.platform !== "linux", "Linux visual baselines");
test.use({
	appEnv: { RIFT_E2E_CONTENT: "real" },
	seedAssetCache: true,
	systemLocale: "en-US",
});

test("four players and team leaders", async ({ appWindow: page }) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.getByRole("button", { name: "Continue", exact: true }).click();
	await page
		.getByRole("navigation", { name: "Main menu" })
		.getByRole("button", { name: "Database" })
		.click();
	await compareFour(page);
	await page.mouse.move(0, 0);
	await captureScreen(page, "compare-stats.png");
	await page.getByRole("radio", { name: "Attributes" }).click();
	await expect(page.getByRole("slider", { name: "Attributes" })).toBeVisible();
	await page.mouse.move(0, 0);
	await captureScreen(page, "compare-attributes.png");
	await teamLeaders(page);
	await page.mouse.move(0, 0);
	await captureScreen(page, "team-leaders.png");
});
