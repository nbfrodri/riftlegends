import type { Locator } from "@playwright/test";
import { expect, test } from "./fixtures";
import { careerWithStaff, misfits, windowScroll } from "./team-staff-flow";

// Plan 30, U5 (#1622): Finances with the longest names and every post of the
// staff covered. Nothing scrolls, no text of the flow is cut or touches another
// and each title stays over its column, with the sidebar folded too.

/** The figures of a list that overlap the next one or leave the window. */
const touching = (list: Locator) =>
	list.getByRole("img").evaluateAll((all) => {
		const boxes = all.map((el) => ({
			name: el.getAttribute("aria-label"),
			box: el.getBoundingClientRect(),
		}));
		return boxes
			.filter(
				({ box }, i) =>
					box.right > innerWidth ||
					box.top + 1 < (boxes[i - 1]?.box.bottom ?? 0),
			)
			.map(({ name }) => name);
	});

/**
 * How far the title of a list is from the left of its column, in px. Both are
 * read at once: the sidebar may still be folding.
 */
const offset = (list: Locator) =>
	list.evaluate((el) => {
		const title = document.getElementById(
			el.getAttribute("aria-labelledby") ?? "",
		);
		const first = el.querySelector('[role="img"]');
		return title && first
			? Math.abs(
					title.getBoundingClientRect().left -
						first.getBoundingClientRect().left,
				)
			: Number.NaN;
	});

for (const { systemLocale, finances, contracts, collapse, panels, steps } of [
	{
		systemLocale: "es-ES",
		finances: "Finanzas",
		contracts: "Contratos",
		collapse: "Contraer",
		panels: ["Presupuesto de fichajes", "Sueldos", "El dinero de la temporada"],
		steps: ["Entra este año", "Se reparte", "A dónde va"],
	},
	{
		systemLocale: "en-US",
		finances: "Finances",
		contracts: "Contracts",
		collapse: "Collapse",
		panels: ["Transfer budget", "Wages", "The season's money"],
		steps: ["Coming in this year", "Shared out", "Where it goes"],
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
			const strip = main.getByRole("region", { name: contracts });
			await expect(strip).toBeVisible();
			// The longest name of the six leagues: cut in its tile, whole when read.
			await expect(
				strip.getByRole("img", { name: /^Baguette Coach/ }),
			).toBeAttached();
			const fits = async (size: string) => {
				// The flow is laid out again after each change of size.
				for (const title of steps) {
					const list = main.getByRole("list", { name: title });
					await expect
						.poll(() => touching(list), `${title} at ${size}`)
						.toEqual([]);
					await expect
						.poll(() => offset(list), `${title} at ${size}`)
						.toBeLessThanOrEqual(1);
				}
				for (const name of panels)
					await expect
						.poll(
							() => misfits(main.getByRole("region", { name, exact: true })),
							`${name} at ${size}`,
						)
						.toEqual([]);
				await expect.poll(() => windowScroll(page), size).toBe(0);
			};
			for (const [width, height] of [
				[1280, 720],
				[1366, 768],
				[1920, 1080],
			] as const) {
				await page.setViewportSize({ width, height });
				await fits(`${width}x${height}`);
				expect(await misfits(sidebar), `sidebar at ${width}`).toEqual([]);
			}
			await sidebar.getByRole("button", { name: collapse }).click();
			await page.setViewportSize({ width: 1280, height: 720 });
			await fits("1280x720, folded");
		} finally {
			await app.close();
		}
	});
