import { enterCareer } from "../career-entry-flow";
import { playToFirstTitle } from "../career-history-flow";
import { expect, launchApp, test } from "../fixtures";
import { captureScreen } from "./capture";

// Plan 27, U6 (#1723, #1724): the history of a fictional career after its
// first title, with the page of the champions and the card of one of them.

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

test("the history of a career", async ({ playwright }, testInfo) => {
	test.setTimeout(120_000);
	const profileDir = testInfo.outputPath("profile");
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
		await page.setViewportSize({ width: 1280, height: 720 });
		await page.emulateMedia({ reducedMotion: "reduce" });
		await enterCareer(app, () =>
			page
				.getByRole("region", { name: "Carrera" })
				.getByRole("button", { name: "Continuar" })
				.click(),
		);
		const sidebar = page.getByRole("complementary");
		await sidebar.getByRole("button", { name: "Historial" }).click();
		await expect(page.getByRole("list", { name: "Campeones" })).toBeVisible();
		await captureScreen(page, "career-history-year.png");
		await page.getByRole("radio", { name: "Palmarés" }).check({ force: true });
		await expect(page.getByRole("combobox", { name: "Club" })).toBeVisible();
		await captureScreen(page, "career-history-wall.png");
		await sidebar.getByRole("button", { name: "Ranking" }).click();
		await page
			.getByRole("table", { name: "Ranking mundial" })
			.locator(`tr[data-row-id="${team}"]`)
			.click();
		await page.getByRole("radio", { name: "Historial" }).check({ force: true });
		await expect(
			page.getByRole("radiogroup", { name: "Año a año" }),
		).toBeVisible();
		await captureScreen(page, "career-history-club.png");
		await page.getByRole("radio", { name: "Plantilla" }).check({ force: true });
		await page
			.getByRole("table", { name: "Plantilla" })
			.getByRole("row")
			.nth(1)
			.click();
		const card = page.getByRole("dialog");
		await card.getByRole("radio", { name: "Carrera" }).check({ force: true });
		await expect(
			card.getByRole("radiogroup", { name: "Año a año" }),
		).toBeVisible();
		await captureScreen(page, "career-history-player.png");
	} finally {
		await app.close();
	}
});
