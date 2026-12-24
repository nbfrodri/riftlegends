import { expect, test } from "../fixtures";
import { careerWithStaff } from "../team-staff-flow";
import { captureScreen } from "./capture";

// Plan 17 market, A3 (#1677, #1884): the Market of a career and the value in a
// player's card.

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

test("the Market and the value in a card", async ({ playwright }, testInfo) => {
	test.setTimeout(120_000);
	const { app, page } = await careerWithStaff(playwright, {
		profileDir: testInfo.outputPath("profile"),
		systemLocale: "es-ES",
		full: "Hanwha Life Esports",
		none: "Dplus Kia",
		keep: ["Gen.G"],
	});
	try {
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page
			.getByRole("complementary")
			.first()
			.getByRole("button", { name: "Mercado" })
			.click();
		const main = page.getByRole("main");
		await expect(
			main.getByRole("region", { name: "Ventana y límites" }),
		).toBeVisible();
		await main.getByRole("button", { name: "Valor", exact: true }).click();
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-market.png");
		// Not a click: the middle of the row is its team, which filters by it.
		await main.locator("tr[data-row-id]").nth(3).press("Enter");
		await expect(
			page.getByRole("dialog").getByRole("img", { name: /^Valor: / }),
		).toBeVisible();
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-market-card.png");
	} finally {
		await app.close();
	}
});
