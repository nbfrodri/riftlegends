import type { Page } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
import { playToFirstTitle } from "./career-history-flow";
import { expect, launchApp, test } from "./fixtures";

// Plan 27, U7 (#1723, #1724): the first title of a career in its history, in
// the card of its best player and in its club, also after reopening it.

const SIZES = [
	[1280, 720],
	[1366, 768],
	[1920, 1080],
] as const;

/** Nothing of the page is out of the window at any size (U6). */
async function fits(page: Page) {
	for (const [width, height] of SIZES) {
		await page.setViewportSize({ width, height });
		await expect
			.poll(() =>
				page
					.getByRole("main")
					.evaluate((main) =>
						[main, ...main.querySelectorAll("section")].every(
							(box) =>
								box.scrollWidth <= box.clientWidth + 1 &&
								box.scrollHeight <= box.clientHeight + 1,
						),
					),
			)
			.toBe(true);
	}
	await page.setViewportSize({ width: 1280, height: 720 });
}

test("the first champions of a career stay in its history", async ({
	playwright,
}, info) => {
	const profileDir = info.outputPath("profile");
	const launch = () =>
		launchApp(
			{ playwright },
			{ profileDir, systemLocale: "es-ES", env: { RIFT_E2E_CORE: "1" } },
		);
	const first = await launch();
	let team = "";
	try {
		team = await playToFirstTitle(first);
	} finally {
		await first.close();
	}
	const app = await launch();
	try {
		const page = await app.firstWindow();
		const sidebar = page.getByRole("complementary", { name: "Barra lateral" });
		const history = sidebar.getByRole("button", { name: "Historial" });
		const headline = page.getByRole("heading", { level: 2 });
		const champions = page.getByRole("list", { name: "Campeones" });
		const open = async () => {
			await enterCareer(app, () =>
				page
					.getByRole("region", { name: "Carrera" })
					.getByRole("button", { name: "Continuar" })
					.click(),
			);
			await history.click();
			await expect(headline).toContainText("gana");
		};
		await open();
		await fits(page);
		const told = await headline.innerText();
		const lineup = await champions.ariaSnapshot();
		const mvp = await champions
			.getByRole("listitem")
			.filter({ hasText: "MVP" })
			.first()
			.locator("b")
			.innerText();

		// The final opens with its games, and coming back finds the same page.
		await page.getByRole("button", { name: "Ver la final" }).click();
		await expect(
			page.getByRole("heading", { level: 1, name: / contra / }),
		).toBeVisible();
		await page.getByRole("button", { name: "Volver" }).click();
		await expect(headline).toHaveText(told, { useInnerText: true });

		await page.getByRole("radio", { name: "Palmarés" }).check({ force: true });
		await fits(page);

		// Its club, with the title in its year.
		await sidebar.getByRole("button", { name: "Ranking" }).click();
		await page
			.getByRole("table", { name: "Ranking mundial" })
			.locator(`tr[data-row-id="${team}"]`)
			.click();
		const roster = page.getByRole("table", { name: "Plantilla" });
		await expect(roster).toBeVisible();
		await page.getByRole("radio", { name: "Historial" }).check({ force: true });
		await expect(
			page
				.getByRole("radiogroup", { name: "Año a año" })
				.getByRole("radio", { name: /Campeón: / }),
		).toBeVisible();
		await fits(page);

		// Its best player keeps the award in his card.
		await page.getByRole("radio", { name: "Plantilla" }).check({ force: true });
		await roster.getByRole("row").filter({ hasText: mvp }).click();
		const card = page.getByRole("dialog");
		await card.getByRole("radio", { name: "Carrera" }).check({ force: true });
		await expect(
			card
				.getByRole("radiogroup", { name: "Año a año" })
				.getByRole("radio", { name: /Campeón: .*MVP de la / }),
		).toBeVisible();
		await page.keyboard.press("Escape");

		await sidebar.getByRole("button", { name: "Menú principal" }).click();
		await open();
		await expect(headline).toHaveText(told, { useInnerText: true });
		await expect.poll(() => champions.ariaSnapshot()).toBe(lineup);
	} finally {
		await app.close();
	}
});
