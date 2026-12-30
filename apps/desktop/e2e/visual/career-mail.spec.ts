import { askedCareer } from "../career-decision-flow";
import { expect, test } from "../fixtures";
import { captureScreen } from "./capture";

// Plan 55 and 56 (#2090): the mail with a decision of the board open, one of
// its answers chosen, and once it is answered.

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

test("a decision in the mail", async ({ playwright }, testInfo) => {
	test.setTimeout(180_000);
	const { app, page } = await askedCareer(playwright, {
		profileDir: testInfo.outputPath("profile"),
		systemLocale: "es-ES",
	});
	try {
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page
			.getByRole("complementary")
			.getByRole("button", { name: /^Correo/ })
			.click();
		const card = page.getByRole("article");
		await expect(card.getByRole("radio")).toHaveCount(3);
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-mail-decision.png");

		await card.getByText("«Acepto, sin adelanto»").click();
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-mail-decision-chosen.png");

		await card.getByRole("button", { name: "Responder" }).click();
		await expect(card.getByRole("radio")).toHaveCount(0);
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-mail-decision-answered.png");
	} finally {
		await app.close();
	}
});
