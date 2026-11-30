import { expect, test } from "../fixtures";
import { captureScreen } from "./capture";

// SV24 (plan 33, #716): the draw ceremony of the MSI bracket in its final
// state, with the real content, the seeded asset cache and a fixed seed.

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

test.use({
	systemLocale: "es-ES",
	appEnv: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
	seedAssetCache: true,
});

test("MSI: the bracket draw, complete", async ({ appWindow: page }) => {
	test.setTimeout(240_000);
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	// The seeded cache lacks the official sounds and the network is off (#555).
	await page
		.getByRole("button", { name: "Continuar", exact: true })
		.click({ timeout: 15_000 });
	await page
		.getByRole("navigation", { name: "Secciones del club" })
		.getByRole("button", { name: "Torneo" })
		.click();
	await page.getByRole("textbox", { name: "Semilla" }).fill("198");
	await page.getByRole("button", { name: "Empezar torneo" }).click();
	await page
		.getByRole("group", { name: "Avance" })
		.getByRole("button", { name: "Hasta fin de fase" })
		.click();
	const ceremony = page.getByRole("dialog", { name: "Sorteo del cuadro, MSI" });
	await expect(ceremony).toBeVisible({ timeout: 120_000 });
	await ceremony.getByRole("button", { name: "Saltar", exact: true }).click();
	await expect(
		ceremony.getByRole("button", { name: "Continuar", exact: true }),
	).toBeFocused();
	await page.mouse.move(0, 0);
	await captureScreen(page, "tournament-draw-ceremony.png");
});
