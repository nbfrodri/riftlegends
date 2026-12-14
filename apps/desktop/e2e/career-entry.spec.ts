import { careerInMenu, enterCareer, holdCareerLoad } from "./career-entry-flow";
import { expect, test } from "./fixtures";

// #1490: entering a career shows the loading screen until its home is ready.
// Main's bridge holds `career.load` until the test lets it go, so the screen
// is seen without a race; nothing waits a fixed time.

test.use({ systemLocale: "es-ES", appEnv: { RIFT_E2E_CORE: "1" } });

test("Continuar shows the loading screen, then the career's home", async ({
	appWindow: page,
	electronApp,
}) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	const resume = await careerInMenu(electronApp, page, "Mi carrera");
	const release = await holdCareerLoad(electronApp);
	await resume.click();

	const loading = page.getByRole("status", { name: "Cargando la carrera" });
	await expect(loading).toBeVisible();
	await expect(loading).toBeFocused();
	await expect(loading.getByText("Mi carrera", { exact: true })).toBeVisible();
	await expect(loading.getByText(/^Temporada \d{4}$/)).toBeVisible();
	await expect(loading.getByText("Abriendo la carrera")).toBeVisible();
	await expect(page.getByRole("heading", { name: "Inicio" })).toHaveCount(0);

	await enterCareer(electronApp, release);
	const home = page.getByRole("heading", { name: "Inicio", level: 1 });
	await expect(home).toBeVisible();
	await expect(loading).toHaveCount(0);
	await expect(home).toBeFocused();
});
