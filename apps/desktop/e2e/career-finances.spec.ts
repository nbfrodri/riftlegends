import { expect, test } from "./fixtures";
import { careerWithStaff, misfits, windowScroll } from "./team-staff-flow";

// Plan 30, U5 (#1622): Finances with the longest names and every post of the
// staff covered. Only its table scrolls, and nothing reads cut.

for (const { systemLocale, finances, contracts } of [
	{ systemLocale: "es-ES", finances: "Finanzas", contracts: "Contratos" },
	{ systemLocale: "en-US", finances: "Finances", contracts: "Contracts" },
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
			await expect(main.getByRole("table", { name: contracts })).toBeVisible();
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
				expect(await misfits(sidebar), `sidebar at ${size}`).toEqual([]);
				expect(await windowScroll(page), size).toBe(0);
			}
		} finally {
			await app.close();
		}
	});
