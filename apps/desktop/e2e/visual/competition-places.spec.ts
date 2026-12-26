import { expect, test } from "../fixtures";
import { captureHovered } from "./capture";

// W7 (plan 12, #2034): before the MSI, the last stage of a league says which
// of its places lead to Worlds and which one is still at stake.

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

test.use({
	systemLocale: "es-ES",
	appEnv: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
	seedAssetCache: true,
});

test("LCK: the Worlds place at stake in the MSI", async ({
	appWindow: page,
}) => {
	test.setTimeout(120_000);
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page
		.getByRole("button", { name: "Continuar", exact: true })
		.click({ timeout: 15_000 });
	await page
		.getByRole("navigation", { name: "Menú principal" })
		.getByRole("button", { name: "Sandbox" })
		.click();
	await page.getByRole("button", { name: "Abrir LCK", exact: true }).click();
	await page.getByRole("combobox", { name: "Fase" }).click();
	await page.getByRole("option").last().click();
	const places = page.getByRole("table", { name: /^Clasificación/ });
	const atStake = places.getByText("Worlds, si la liga gana plaza en el MSI");
	await expect(atStake).toBeVisible();
	await captureHovered(
		"competition-places-at-stake.png",
		places.locator("[data-tooltip]"),
	);
});
