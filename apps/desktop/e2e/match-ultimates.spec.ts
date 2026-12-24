import { expect, launchApp, test } from "./fixtures";
import { pauseOnDeath } from "./match-death";
import { prepareDraft } from "./match-draft";
import { installTestCache } from "./test-cache";

/**
 * #1183: with the ultimate icons cached, the face to face shows each
 * champion's own icon on the photo, and it still fits at the minimum size.
 */
test("the match shows each champion's ultimate icon, in the face to face and in the log", async ({
	playwright,
}, testInfo) => {
	// Waits up to 120 s for a death.
	test.setTimeout(180_000);
	const profileDir = testInfo.outputPath("profile");
	await installTestCache(profileDir, { ultimates: true });
	const app = await launchApp(
		{ playwright },
		{
			profileDir,
			systemLocale: "es-ES",
			env: { RIFT_E2E_CORE: "1" },
		},
	);
	try {
		const page = await app.firstWindow();
		await page.setViewportSize({ width: 1280, height: 720 });
		await page
			.getByRole("button", { name: "Draft rápido", exact: true })
			.click();
		await app.evaluate(prepareDraft);
		await page.getByRole("button", { name: "Empezar serie" }).click();
		await page.getByRole("button", { name: "Jugar", exact: true }).click();
		await expect(page.getByRole("timer")).toBeVisible();
		await page
			.getByRole("radio", { name: "Cara a cara" })
			.check({ force: true });
		const table = page.getByRole("table", { name: "Cara a cara" });
		await pauseOnDeath(page, table);
		for (const size of [
			{ width: 1280, height: 720 },
			{ width: 1920, height: 1080 },
		]) {
			await page.setViewportSize(size);
			await expect(table).toBeInViewport({ ratio: 1 });
			// The badge never covers a dead player's respawn number.
			const overlaps = await table.evaluate((root) =>
				[...root.querySelectorAll("[data-respawn]")].map((number) => {
					const a = number.getBoundingClientRect();
					const badge = number
						.closest("[data-lane-player]")
						?.querySelector("[data-ult]");
					if (!badge) return true;
					const b = badge.getBoundingClientRect();
					return !(
						a.right <= b.left ||
						b.right <= a.left ||
						a.bottom <= b.top ||
						b.bottom <= a.top
					);
				}),
			);
			expect(overlaps.length).toBeGreaterThan(0);
			expect(overlaps.some(Boolean)).toBe(false);
		}
		await page.setViewportSize({ width: 1280, height: 720 });
		await page.getByRole("radio", { name: "Mapa" }).check({ force: true });
		await expect(
			page
				.getByRole("list", { name: "Eventos de la partida" })
				.getByRole("listitem")
				.first(),
		).toBeVisible();
		await page.getByRole("button", { name: "Saltar al final" }).click();
		await page.mouse.move(0, 0);
		const log = page.getByRole("list", { name: "Eventos de la partida" });
		for (const size of [
			{ width: 1280, height: 720 },
			{ width: 1920, height: 1080 },
		]) {
			await page.setViewportSize(size);
			await page.screenshot({
				path: testInfo.outputPath(`map-${size.width}x${size.height}.png`),
			});
		}
		// The log's «Sin» note shows an icon per missing ultimate.
		const icons = log.locator("[data-resource=ult] img[src*='/ults/']");
		expect(await icons.count()).toBeGreaterThan(0);
		for (const icon of await icons.all())
			await expect
				.poll(() => icon.evaluate((img: HTMLImageElement) => img.naturalWidth))
				.toBe(64);

		await page
			.getByRole("radio", { name: "Cara a cara" })
			.check({ force: true });
		for (const size of [
			{ width: 1280, height: 720 },
			{ width: 1920, height: 1080 },
		]) {
			await page.setViewportSize(size);
			await expect(table).toBeInViewport({ ratio: 1 });
			const slots = table.locator("[data-ult]");
			await expect(slots).toHaveCount(10);
			for (const slot of await slots.all()) {
				await expect(slot.locator("img[src*='/ults/']")).toBeVisible();
				await expect(slot).toBeInViewport({ ratio: 1 });
			}
			const rows = await table
				.locator("tbody tr")
				.evaluateAll((all) => all.map((r) => r.getBoundingClientRect().height));
			for (const row of rows) expect(row).toBeGreaterThanOrEqual(56);
			await page.mouse.move(0, 0);
			await page.screenshot({
				path: testInfo.outputPath(
					`face-to-face-${size.width}x${size.height}.png`,
				),
			});
		}
	} finally {
		await app.close();
	}
});
