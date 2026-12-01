import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { catalogPath } from "../src/main/assets/catalog";
import { expect, launchApp, test } from "./fixtures";
import { installTestCache } from "./test-cache";

// Plan 32, C4. The profile lives under test-results, so the player's own
// settings and cache are never read or reset.

test("C4: «Reset settings» puts the page and main settings back and keeps the cache", async ({
	playwright,
	systemLocale,
}, testInfo) => {
	const profileDir = testInfo.outputPath("profile");
	await installTestCache(profileDir);
	const catalog = join(
		profileDir,
		"assets",
		"cdragon",
		"16.23",
		catalogPath("en"),
	);
	writeFileSync(
		join(profileDir, "settings.json"),
		JSON.stringify({
			version: 1,
			window: { maximized: false, fullScreen: false },
			zoom: 90,
		}),
	);
	const app = await launchApp({ playwright }, { profileDir, systemLocale });
	try {
		const page = await app.firstWindow();
		await page.evaluate(() => {
			localStorage.setItem("riftlegends.language", "es");
			localStorage.setItem("riftlegends.gameCursor", "off");
		});
		await page.reload();
		await expect(page.locator("html")).toHaveAttribute("lang", "es");
		await page
			.getByRole("navigation", { name: "Secciones del club" })
			.getByRole("button", { name: "Ajustes" })
			.click();
		await page.getByRole("tab", { name: "Datos" }).click();
		await page.getByRole("button", { name: "Restablecer ajustes" }).click();
		const dialog = page.getByRole("alertdialog", {
			name: "¿Restablecer los ajustes?",
		});
		await dialog.getByRole("button", { name: "Restablecer" }).click();

		// The language follows the system again (--lang=en-US).
		await expect(page.locator("html")).toHaveAttribute("lang", "en");
		await expect
			.poll(() =>
				app.evaluate(({ BrowserWindow }) =>
					BrowserWindow.getAllWindows()[0]?.webContents.getZoomFactor(),
				),
			)
			.toBe(1);
		expect(
			await page.evaluate(() =>
				Object.keys(localStorage).filter((key) =>
					key.startsWith("riftlegends."),
				),
			),
		).toEqual([]);
		expect(
			JSON.parse(readFileSync(join(profileDir, "settings.json"), "utf8")).zoom,
		).toBe(100);
		expect(existsSync(catalog)).toBe(true);
	} finally {
		await app.close();
	}
});
