import { enterCareer } from "../career-entry-flow";
import { expect, test } from "../fixtures";
import { captureHovered, captureScreen } from "./capture";

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

test.use({
	systemLocale: "es-ES",
	appEnv: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
	seedAssetCache: true,
});

// Plan 16, U2 (#1997) and plan 27, R2 (#1721): Faker's card in a career, with
// the breakdown of the popularity and of the honours.
test("the player card in a career", async ({
	appWindow: page,
	electronApp,
}) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.getByRole("button", { name: "Continuar", exact: true }).click();
	await page
		.getByRole("region", { name: "Carrera" })
		.getByRole("button", { name: "Nueva" })
		.click();
	await page.getByRole("radio", { name: /^T1/ }).click();
	await page.getByRole("button", { name: "Siguiente" }).click();
	await enterCareer(electronApp, () =>
		page.getByRole("button", { name: "Empezar" }).click(),
	);
	await expect(
		page.getByRole("heading", { level: 1, name: "Inicio" }),
	).toBeFocused();
	await page.getByRole("button", { name: "Plantilla" }).press("Enter");
	await page
		.getByRole("table", { name: "Plantilla" })
		.getByText("Faker", { exact: true })
		.click();
	const card = page.getByRole("dialog");
	const popularity = card.getByRole("img", { name: /^Popularidad: / });
	await expect(popularity).toBeVisible();
	await captureScreen(page, "career-player-card.png");
	await captureHovered(electronApp, "career-player-popularity.png", popularity);
	await captureHovered(
		electronApp,
		"career-player-honours.png",
		card
			.getByRole("region", { name: "Palmarés" })
			.getByRole("img", { name: /Antes de la carrera/ }),
	);
});
