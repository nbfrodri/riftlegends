import type { Page } from "@playwright/test";
import { emulateFocus, expect, launchApp, test } from "./fixtures";
import { test as startupTest } from "./startup-fixtures";
import { installTestCache } from "./test-cache";

/** The tracks that really started playing, in order (see `music.ts`). */
const played = (page: Page) =>
	page.evaluate(() =>
		performance
			.getEntriesByType("mark")
			.map((mark) => mark.name)
			.filter((name) => name.startsWith("music:")),
	);

/**
 * The music waits for the window to be in front (it pauses in the background).
 * The OS cannot be trusted to give focus: Windows refuses or takes it back
 * (#941, #1244), which pauses the music and aborts its pending `play()`. The
 * page is told it has focus instead, and the wait is for that state.
 */
async function focus(page: Page) {
	await emulateFocus(page);
	await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(true);
}

/** The music starts with the main menu, however long the loading screen takes. */
async function openMenu(page: Page) {
	await focus(page);
	const menu = page.getByRole("navigation", { name: "Main menu" });
	await menu.waitFor();
	return menu;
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
		const menu = await openMenu(page);
		await expect.poll(() => played(page)).not.toEqual([]);
		await menu.getByRole("button", { name: "Settings" }).click();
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
		await openMenu(page);
		await expect.poll(() => played(page)).toEqual(["music:peaceAtLast"]);
	} finally {
		await second.close();
	}
});

// #1326: the loading screen before the main menu stays quiet.
startupTest(
	"the music waits on the loading screen and starts with the main menu",
	async ({ startup }) => {
		const { page, profile, release } = startup;
		await expect(page.getByRole("progressbar")).toBeVisible();
		// Every media element that starts playing, from now on.
		await page.evaluate(() => {
			const plays: string[] = [];
			const play = HTMLMediaElement.prototype.play;
			HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
				plays.push(this.src);
				return play.call(this);
			};
			Object.assign(window, { riftPlays: plays });
		});
		await focus(page);
		// The music follows the window's focus. Going to the background and
		// back pauses a playing track and plays it again, or starts one that
		// waited for focus: a quiet page has no player to wake.
		const plays = await page.evaluate(() => {
			const hasFocus = document.hasFocus;
			document.hasFocus = () => false;
			window.dispatchEvent(new Event("blur"));
			document.hasFocus = hasFocus;
			window.dispatchEvent(new Event("focus"));
			return (window as unknown as { riftPlays: string[] }).riftPlays;
		});
		expect(plays).toEqual([]);

		await installTestCache(profile);
		await release();
		await page
			.getByRole("button", { name: "Continue" })
			.click({ timeout: 15000 });
		await expect(
			page.getByRole("navigation", { name: "Main menu" }),
		).toBeVisible({ timeout: 15000 });
		await expect.poll(() => played(page)).not.toEqual([]);
	},
);
