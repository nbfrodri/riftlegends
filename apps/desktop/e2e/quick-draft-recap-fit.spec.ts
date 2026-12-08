import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { playQuickDraft } from "./quick-draft-flow";

test.use({ systemLocale: "es-ES", appEnv: { RIFT_E2E_CORE: "1" } });

const sizes = [
	{ width: 1280, height: 720 },
	{ width: 1366, height: 768 },
	{ width: 1920, height: 1080 },
];

/** How far the window and the main area scroll; zero when everything fits. */
const overflow = (page: Page) =>
	page.evaluate(() => {
		const main = document.querySelector("main");
		return {
			page: document.documentElement.scrollHeight - innerHeight,
			main: main ? main.scrollHeight - main.clientHeight : 0,
		};
	});

/**
 * #1081: the recap is as tall as its maps. Its panel ends right under the last
 * row, and the rows are all the same, ordinary height: a Bo1 is one row, not
 * one row stretched over the report.
 */
async function expectRecapSizedToMaps(page: Page, maps: number) {
	const table = page.getByRole("table", { name: "Recorrido de la serie" });
	await expect(table.locator("tbody tr")).toHaveCount(maps);
	const measured = await table.evaluate((el) => {
		const section = el.closest("section")?.getBoundingClientRect();
		const rows = [...el.querySelectorAll("tbody tr")].map((row) =>
			row.getBoundingClientRect(),
		);
		const last = rows.at(-1);
		// #1170: space above and under each row's «Ver» button.
		const buttons = [...el.querySelectorAll("tbody tr")].map((row) => {
			const box = row.getBoundingClientRect();
			const button = row.querySelector("button")?.getBoundingClientRect();
			return button
				? { top: button.top - box.top, bottom: box.bottom - button.bottom }
				: { top: -1, bottom: -1 };
		});
		return {
			buttons,
			heights: rows.map((box) => Math.round(box.height)),
			below: section && last ? Math.round(section.bottom - last.bottom) : -1,
		};
	});
	const where = `${maps} maps at ${page.viewportSize()?.width}px`;
	// Rows keep an ordinary height whatever the number of maps.
	for (const height of measured.heights)
		expect(height, `row height, ${where}`).toBeLessThanOrEqual(80);
	expect(
		Math.max(...measured.heights) - Math.min(...measured.heights),
		`rows differ, ${where}`,
	).toBeLessThanOrEqual(2);
	// #1170: «Ver» sits in the middle of its row, with room above and under it.
	for (const { top, bottom } of measured.buttons) {
		const gaps = `above ${top} and under ${bottom}, ${where}`;
		expect(Math.min(top, bottom), `«Ver» gap ${gaps}`).toBeGreaterThanOrEqual(
			5,
		);
		expect(
			Math.abs(top - bottom),
			`«Ver» not centred, ${gaps}`,
		).toBeLessThanOrEqual(2);
	}
	// Nothing empty under the rows: only the panel's own padding.
	expect(measured.below, `space under the rows, ${where}`).toBeLessThanOrEqual(
		16,
	);
}

for (const bestOf of [1, 3, 5] as const) {
	test(`#1081: the series recap of a Bo${bestOf} is sized to its maps and fits the window`, async ({
		electronApp,
		appWindow,
	}) => {
		test.setTimeout(240_000);
		await appWindow.setViewportSize({ width: 1366, height: 768 });
		let checked = false;
		await playQuickDraft(electronApp, appWindow, bestOf, async (screen) => {
			if (screen !== "series-result") return;
			const maps = await appWindow
				.getByRole("table", { name: "Recorrido de la serie" })
				.locator("tbody tr")
				.count();
			expect(maps).toBeGreaterThanOrEqual((bestOf + 1) / 2);
			expect(maps).toBeLessThanOrEqual(bestOf);
			for (const size of sizes) {
				await appWindow.setViewportSize(size);
				expect(await overflow(appWindow)).toEqual({ page: 0, main: 0 });
				await expectRecapSizedToMaps(appWindow, maps);
			}
			checked = true;
		});
		expect(checked).toBe(true);
	});
}
