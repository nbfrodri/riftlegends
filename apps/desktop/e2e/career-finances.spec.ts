import type { Locator } from "@playwright/test";
import { expect, test } from "./fixtures";
import { careerWithStaff, misfits, windowScroll } from "./team-staff-flow";

// Plan 30, U5 (#1622): Finances with the longest names and every post of the
// staff covered. Only its table scrolls, nothing reads cut, and an estimated figure
// keeps its digits in line with the rest.

/** Where the figures of each of these end, without the mark of an estimate. */
const figureEnds = (cells: Locator) =>
	cells.evaluateAll((all) =>
		all.map((cell) => {
			const text = document
				.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
				.nextNode();
			const range = document.createRange();
			if (text) range.selectNodeContents(text);
			return Math.round(range.getBoundingClientRect().right);
		}),
	);

/** The texts of the table that do not fit in their column. */
const cut = (table: Locator) =>
	table
		.locator("[data-cell-text], th")
		.evaluateAll((all) =>
			all
				.filter((el) => el.scrollWidth > el.clientWidth)
				.map((el) => el.textContent),
		);

for (const { systemLocale, finances, contracts, wages } of [
	{
		systemLocale: "es-ES",
		finances: "Finanzas",
		contracts: "Contratos",
		wages: "Sueldos",
	},
	{
		systemLocale: "en-US",
		finances: "Finances",
		contracts: "Contracts",
		wages: "Wages",
	},
])
	test(`Finances and the sidebar fit from 1280x720 up in ${systemLocale}`, async ({
		playwright,
	}, testInfo) => {
		const { app, page } = await careerWithStaff(playwright, {
			profileDir: testInfo.outputPath("profile"),
			systemLocale,
			full: "Gen.G",
			none: "Dplus Kia",
			keep: [],
		});
		try {
			const sidebar = page.getByRole("complementary");
			await sidebar.getByRole("button", { name: finances }).click();
			const main = page.getByRole("main");
			const table = main.getByRole("table", { name: contracts });
			await expect(table).toBeVisible();
			// The longest name of the six leagues.
			await expect(table.getByText("Baguette Coach")).toBeAttached();
			for (const [width, height] of [
				[1280, 720],
				[1366, 768],
				[1920, 1080],
			] as const) {
				await page.setViewportSize({ width, height });
				const size = `${width}x${height}`;
				for (const panel of await main.getByRole("region").all())
					if (!(await panel.getByRole("table").count()))
						expect(await misfits(panel), size).toEqual([]);
				expect(await cut(table), size).toEqual([]);
				for (const figures of [
					main.getByRole("region", { name: wages }).locator("dd"),
					table.locator("tbody td:nth-child(3)"),
				])
					expect(new Set(await figureEnds(figures)).size, size).toBe(1);
				expect(await misfits(sidebar), `sidebar at ${size}`).toEqual([]);
				expect(await windowScroll(page), size).toBe(0);
			}
		} finally {
			await app.close();
		}
	});
