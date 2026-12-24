import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Plays from the face to face until somebody is dead and pauses there. A game
 * may end with everybody alive, so its last second does not serve.
 */
export async function pauseOnDeath(
	page: Page,
	faceToFace: Locator,
): Promise<Locator> {
	// ×4 keeps the sampled seconds short enough to catch a death.
	await page.getByRole("radio", { name: "×4" }).check({ force: true });
	const dead = faceToFace.locator("[data-lane-player][data-dead]").first();
	// He may respawn before the pause lands: resume and wait for another death.
	await expect(async () => {
		const resume = page.getByRole("button", { name: "Reanudar" });
		if (await resume.isVisible()) await resume.click();
		await expect(dead).toBeVisible({ timeout: 30_000 });
		await page.getByRole("button", { name: "Pausar" }).click();
		await expect(dead).toBeVisible({ timeout: 500 });
	}).toPass({ timeout: 120_000 });
	return dead;
}
