import type { ElectronApplication, Page } from "@playwright/test";
import { expect, launchApp, test } from "./fixtures";

/** The tracks that really started playing, in order (see `music.ts`). */
const played = (page: Page) =>
	page.evaluate(() =>
		performance
			.getEntriesByType("mark")
			.map((mark) => mark.name)
			.filter((name) => name.startsWith("music:")),
	);

/** The music waits for the window to be in front (it pauses in the background). */
async function focus(app: ElectronApplication, page: Page) {
	await app.evaluate(({ BrowserWindow }) =>
		BrowserWindow.getAllWindows()[0]?.focus(),
	);
	await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(true);
}

// #835: the bundled music plays offline, and the chosen track survives a relaunch.
test("the music starts with the app, follows the chosen track and keeps it after a relaunch", async ({
	playwright,
	systemLocale,
}, testInfo) => {
	const options = { profileDir: testInfo.outputPath("profile"), systemLocale };
	const first = await launchApp({ playwright }, options);
	try {
		const page = await first.firstWindow();
		await focus(first, page);
		await expect.poll(() => played(page)).not.toEqual([]);
		await page
			.getByRole("navigation", { name: "Main menu" })
			.getByRole("button", { name: "Settings" })
			.click();
		await page.getByRole("tab", { name: "Sound" }).click();
		await page.getByRole("combobox", { name: "Music" }).click();
		await page.getByRole("option", { name: "Peace At Last (Loop)" }).click();
		await expect
			.poll(async () => (await played(page)).at(-1))
			.toBe("music:peaceAtLast");
	} finally {
		await first.close();
	}

	const second = await launchApp({ playwright }, options);
	try {
		const page = await second.firstWindow();
		await focus(second, page);
		await expect.poll(() => played(page)).toEqual(["music:peaceAtLast"]);
	} finally {
		await second.close();
	}
});
