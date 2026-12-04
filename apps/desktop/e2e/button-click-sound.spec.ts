import { emulateFocus, expect, test } from "./fixtures";

declare global {
	interface Window {
		clickSounds: number;
	}
}

// #493: offline there is no cache, so buttons play our own synthesized click.
test("a button click plays the click sound, a disabled one does not", async ({
	appWindow: page,
}) => {
	await emulateFocus(page);
	// The player replaces its mark on every click, so an observer counts them.
	await page.evaluate(() => {
		window.clickSounds = 0;
		new PerformanceObserver((list) => {
			window.clickSounds += list.getEntriesByName("sound:click").length;
		}).observe({ type: "mark" });
	});
	const clicks = () => page.evaluate(() => window.clickSounds);

	await page
		.getByRole("navigation", { name: "Main menu" })
		.getByRole("button", { name: "Database" })
		.click();
	await expect.poll(clicks).toBe(1);

	// "Clear filters" is disabled while no filter is on. An enabled button
	// clicked after it proves the clicks were heard: its sound comes after the
	// one the disabled button would have played.
	const panel = page.getByRole("complementary", { name: "Filters" });
	const clear = panel.getByRole("button", { name: "Clear filters" });
	await expect(clear).toBeDisabled();
	await clear.click({ force: true });
	await panel.getByRole("button", { name: "Starters" }).click();
	await expect.poll(clicks).toBeGreaterThanOrEqual(2);
	expect(await clicks()).toBe(2);
});
