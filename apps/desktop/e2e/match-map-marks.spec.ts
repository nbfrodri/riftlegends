import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { prepareDraft } from "./match-draft";

test.use({ systemLocale: "es-ES", appEnv: { RIFT_E2E_CORE: "1" } });

/** Plays until the map marks a play and stops the clock there. */
async function pauseOnMark(page: Page): Promise<Locator> {
	const mark = page.locator("[data-play] [role=img]").first();
	// A mark may go before the pause lands: resume and wait for another one.
	await expect(async () => {
		const resume = page.getByRole("button", { name: "Reanudar" });
		if (await resume.isVisible()) await resume.click();
		await expect(mark).toBeVisible({ timeout: 30_000 });
		await page.getByRole("button", { name: "Pausar" }).click();
		await expect(mark).toBeVisible({ timeout: 500 });
	}).toPass({ timeout: 120_000 });
	return mark;
}

const clockOf = async (page: Page) => {
	const [minutes = 0, seconds = 0] = (
		(await page.getByRole("timer").textContent()) ?? ""
	)
		.split(":")
		.map(Number);
	return minutes * 60 + seconds;
};

test("#2142: the tooltip of a play's mark stays while the game runs under the pointer", async ({
	electronApp,
	appWindow: page,
}) => {
	test.setTimeout(180_000);
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.getByRole("button", { name: "Draft rápido", exact: true }).click();
	await electronApp.evaluate(prepareDraft);
	await page.getByRole("button", { name: "Empezar serie" }).click();
	await page.getByRole("button", { name: "Jugar", exact: true }).click();
	await expect(page.getByRole("timer")).toBeVisible();

	const name = await (await pauseOnMark(page)).getAttribute("aria-label");
	if (!name) throw new Error("A mark without a name");
	const mark = page
		.locator("[data-play]")
		.getByRole("img", { name, exact: true });
	await mark.hover();
	const tooltip = page.getByRole("tooltip");
	// The play, its team and its minute, then who died or what was taken.
	await expect(tooltip).toContainText(/ para (Forge|Shoal), \d\d:\d\d/);
	const text = (await tooltip.textContent()) ?? "";

	// Resume from the keyboard, so the pointer never leaves the mark, and let
	// the game go far past the 30 seconds the mark lives.
	const paused = await clockOf(page);
	await page
		.getByRole("button", { name: "Pausar" })
		.or(page.getByRole("button", { name: "Reanudar" }))
		.evaluate((button: HTMLButtonElement) => button.click());
	await expect
		.poll(() => clockOf(page), { timeout: 60_000 })
		.toBeGreaterThan(paused + 90);
	await expect(tooltip).toHaveText(text);
	await expect(page.locator("[data-play]", { has: mark })).toHaveCSS(
		"opacity",
		"1",
	);

	await page.mouse.move(0, 0);
	await expect(tooltip).toBeHidden();
	await expect(mark).toBeHidden();
});
