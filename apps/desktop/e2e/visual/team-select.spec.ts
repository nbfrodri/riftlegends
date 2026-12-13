import { expect, test } from "../fixtures";
import { captureScreen } from "./capture";

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

test.use({ systemLocale: "es-ES" });

// #1494: team selectors and the repeated-team notice, with the real leagues
// (the fictional content has no presets, so no slot can repeat a team).
test.describe("Selectores de equipo", () => {
	test.use({
		appEnv: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
		seedAssetCache: true,
	});

	test.beforeEach(async ({ appWindow }) => {
		await appWindow.setViewportSize({ width: 1366, height: 768 });
		await appWindow.emulateMedia({ reducedMotion: "reduce" });
		await appWindow
			.getByRole("button", { name: "Continuar", exact: true })
			.click({ timeout: 15_000 });
	});

	test("Draft rápido: lista con el equipo elegido", async ({ appWindow }) => {
		await appWindow.getByRole("button", { name: "Draft rápido" }).click();
		await appWindow.getByRole("combobox", { name: "Mi equipo" }).click();
		await expect(
			appWindow.getByRole("option", { selected: true }),
		).toBeVisible();
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "team-select-quick-draft.png");
	});

	test("Torneo: lista con el equipo elegido y aviso de equipo repetido", async ({
		appWindow,
	}) => {
		await appWindow
			.getByRole("navigation", { name: "Menú principal" })
			.getByRole("button", { name: "Torneo" })
			.click();
		// The seed field starts random and shows in the capture.
		await appWindow.getByRole("textbox", { name: "Semilla" }).fill("198");
		const slot = appWindow.getByRole("combobox", { name: "LCK, puesto 2" });
		await slot.click();
		await expect(
			appWindow.getByRole("option", { selected: true }),
		).toBeVisible();
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "team-select-tournament.png");
		await appWindow
			.getByRole("group", { name: "LCK" })
			.getByRole("option")
			.first()
			.click();
		await expect(appWindow.getByRole("alert")).toBeVisible();
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "tournament-duplicate-team.png");
	});
});
