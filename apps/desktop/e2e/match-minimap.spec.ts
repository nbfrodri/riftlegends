import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { playQuickDraftBo5 } from "./quick-draft-flow";

// #1310: the cache keeps the minimap enlarged to 1024×1024, and the map never
// shows it above those pixels: on a large window the panel shows around it.
test.use({
	systemLocale: "es-ES",
	appEnv: { RIFT_E2E_CORE: "1" },
	seedAssetCache: true,
	seedMinimap: true,
});

async function expectSharpMap(page: Page) {
	for (const size of [
		{ width: 1280, height: 720 },
		{ width: 1366, height: 768 },
		{ width: 1920, height: 1080 },
		{ width: 2560, height: 1440 },
	]) {
		await page.setViewportSize(size);
		const image = page.locator("img[data-minimap]");
		await expect(image).toBeInViewport({ ratio: 1 });
		const shown = await page.locator("[data-rift-map]").evaluate((map) => {
			const img = map.querySelector<HTMLImageElement>("img[data-minimap]");
			const cell = map.parentElement?.getBoundingClientRect();
			if (!img || !cell) throw new Error("Missing minimap or cell");
			const box = map.getBoundingClientRect();
			const art = img.getBoundingClientRect();
			return {
				art: art.toJSON(),
				map: box.toJSON(),
				overflow: Math.max(
					cell.left - art.left,
					art.right - cell.right,
					cell.top - art.top,
					art.bottom - cell.bottom,
				),
				natural: img.naturalWidth,
				physical: Math.round(box.width * devicePixelRatio),
				cell: Math.min(cell.width, cell.height),
				css: box.width,
			};
		});
		// #1546: the full square lines up with the marks and fits on all four sides.
		expect(shown.art).toEqual(shown.map);
		expect(shown.art.width).toBe(shown.art.height);
		expect(shown.overflow).toBeLessThanOrEqual(0);
		expect(shown.natural, `${size.width}px`).toBe(1024);
		expect(shown.physical, `${size.width}px`).toBeLessThanOrEqual(1024);
		// As large as the cell allows, up to the minimap's pixels.
		expect(shown.css, `${size.width}px`).toBeGreaterThanOrEqual(
			Math.min(shown.cell, 1024) - 2,
		);
		if (size.width < 2560)
			await page.screenshot({
				path: test.info().outputPath(`map-${size.width}.png`),
			});
	}
	await page.setViewportSize({ width: 1366, height: 768 });
}

test("#1310: the match map shows the enlarged minimap, never above its pixels", async ({
	electronApp,
	appWindow,
}) => {
	test.setTimeout(240_000);
	// Without the official sounds the cache may ask to go on offline (#555).
	const proceed = appWindow.getByRole("button", {
		name: "Continuar",
		exact: true,
	});
	const menu = appWindow.getByRole("navigation", {
		name: "Menú principal",
		exact: true,
	});
	await expect(proceed.or(menu).first()).toBeVisible({ timeout: 15_000 });
	if (await proceed.isVisible()) await proceed.click();
	await expect(menu).toBeVisible({ timeout: 15_000 });
	let checked = false;
	await playQuickDraftBo5(electronApp, appWindow, async (screen) => {
		if (screen === "match" && !checked) {
			checked = true;
			await expectSharpMap(appWindow);
		}
	});
	expect(checked).toBe(true);
});
