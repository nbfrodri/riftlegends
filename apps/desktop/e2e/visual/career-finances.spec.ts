import { expect, test } from "../fixtures";
import { careerWithStaff } from "../team-staff-flow";
import { captureScreen } from "./capture";

// Plan 30, U5 (#1622): the preseason meeting before and after asking for more,
// what is left on Inicio, and Carrera > Finanzas with its fans (#2018).

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

test("the budget: the meeting, Inicio and Finances", async ({
	playwright,
}, testInfo) => {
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
		const sidebar = page.getByRole("complementary");
		await sidebar.getByRole("button", { name: "Continuar" }).click();
		const meeting = page.getByRole("dialog", {
			name: "Reunión con la directiva",
		});
		await expect(
			meeting.getByRole("group", { name: "Fichajes" }),
		).toBeVisible();
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-budget-meeting.png");
		await meeting.getByRole("button", { name: "Pedir más" }).click();
		await expect(meeting.getByRole("status").locator("p")).toBeFocused();
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-budget-answer.png");
		await meeting.getByRole("button", { name: "Cerrar" }).click();
		await expect(page.getByRole("region", { name: "Finanzas" })).toBeVisible();
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-home-finances.png");
		await sidebar.getByRole("button", { name: "Finanzas" }).click();
		await expect(page.getByRole("region", { name: "Contratos" })).toBeVisible();
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-finances.png");
		await page.locator("label", { hasText: "Afición" }).click();
		await expect(page.getByTestId("stand")).toBeVisible();
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-finances-fans.png");
	} finally {
		await app.close();
	}
});
