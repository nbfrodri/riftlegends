import { expect, test } from "../fixtures";
import { captureScreen } from "./capture";

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

test.use({
	systemLocale: "es-ES",
	appEnv: { RIFT_E2E_CONTENT: "real" },
	seedAssetCache: true,
});

// Plan 28 §6 (#1506, #2007): the two steps of «Nueva carrera» at the minimum
// window, with the real leagues and the largest one (LPL) chosen; the club as
// a poster and face to face with the next one.
test("Nueva carrera: equipo y ajustes de la carrera", async ({ appWindow }) => {
	await appWindow.setViewportSize({ width: 1280, height: 720 });
	await appWindow.emulateMedia({ reducedMotion: "reduce" });
	await appWindow
		.getByRole("button", { name: "Continuar", exact: true })
		.click({ timeout: 15_000 });
	await appWindow
		.getByRole("navigation", { name: "Menú principal", exact: true })
		.getByRole("region", { name: "Carrera" })
		.getByRole("button", { name: "Nueva" })
		.click();
	await appWindow
		.getByRole("radiogroup", { name: "Liga" })
		.getByText("LPL", { exact: true })
		.click();
	await expect(
		appWindow
			.getByRole("radiogroup", { name: "Equipos de LPL" })
			.getByRole("radio"),
	).toHaveCount(14);
	await appWindow.mouse.move(0, 0);
	await captureScreen(appWindow, "new-career-team.png");
	await appWindow.getByRole("button", { name: "Comparar" }).click();
	await expect(
		appWindow.getByRole("region", { name: "Cara a cara" }),
	).toBeVisible();
	await appWindow.mouse.move(0, 0);
	await captureScreen(appWindow, "new-career-versus.png");
	await appWindow.getByRole("button", { name: "Siguiente" }).click();
	await expect(
		appWindow.getByRole("heading", { name: "Ajustes de la carrera", level: 1 }),
	).toBeFocused();
	await appWindow.mouse.move(0, 0);
	await captureScreen(appWindow, "new-career-settings.png");
});
