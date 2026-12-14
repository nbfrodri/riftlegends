import { careerInMenu, holdCareerLoad } from "../career-entry-flow";
import { expect, test } from "../fixtures";
import { captureScreen } from "./capture";

// #1490: the loading screen of a career, held while `career.load` waits.

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

test.use({ systemLocale: "es-ES", appEnv: { RIFT_E2E_CORE: "1" } });

test("Loading screen of a career", async ({ appWindow: page, electronApp }) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	const resume = await careerInMenu(electronApp, page, "Mi carrera");
	const release = await holdCareerLoad(electronApp);
	await resume.click();
	await expect(
		page.getByRole("status", { name: "Cargando la carrera" }),
	).toBeVisible();
	await page.mouse.move(0, 0);
	await captureScreen(page, "career-loading.png");
	await release();
});
