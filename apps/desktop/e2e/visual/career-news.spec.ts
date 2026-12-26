import { careerWithNews } from "../career-news-flow";
import { expect, test } from "../fixtures";
import { captureScreen } from "./capture";

// Plan 22, U2 (#2044): the notice of Inicio, the last week with each of its
// stories in the lead, a quiet week and the first one of the career.

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

test("the news of a career", async ({ playwright }, testInfo) => {
	test.setTimeout(120_000);
	const { app, page } = await careerWithNews(playwright, {
		profileDir: testInfo.outputPath("profile"),
		systemLocale: "es-ES",
	});
	try {
		await page.setViewportSize({ width: 1280, height: 720 });
		await page.emulateMedia({ reducedMotion: "reduce" });
		const notice = page
			.getByRole("list", { name: "Avisos" })
			.getByRole("button", { name: /número 1 del mundo/ });
		await expect(notice).toBeVisible();
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-news-notice.png");

		await notice.click();
		const lead = page.getByRole("heading", { level: 2 });
		const others = page
			.getByRole("list", { name: "Más noticias" })
			.getByRole("button");
		await expect(others).toHaveCount(2);
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-news.png");
		for (const [index, name] of ["second", "third"].entries()) {
			const story = others.nth(index);
			const title = await story.locator("b").last().innerText();
			await story.click();
			await expect(lead).toHaveText(title);
			await page.mouse.move(0, 0);
			await captureScreen(page, `career-news-${name}.png`);
		}

		const weeks = page
			.getByRole("radiogroup", { name: "Semana" })
			.getByRole("radio");
		await weeks.last().focus();
		await page.keyboard.press("ArrowLeft");
		await expect(lead).toHaveText("Shoal, número 1 del mundo");
		await page.keyboard.press("ArrowLeft");
		await expect(lead).toHaveText("Una semana tranquila");
		await captureScreen(page, "career-news-quiet.png");
		await page.keyboard.press("Home");
		await expect(lead).toHaveText("Tu carrera empieza aquí");
		await captureScreen(page, "career-news-first.png");
	} finally {
		await app.close();
	}
});
