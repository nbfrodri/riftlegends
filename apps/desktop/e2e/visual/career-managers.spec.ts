import { join } from "node:path";
import { enterCareer } from "../career-entry-flow";
import { offerOfShoal, playSeries } from "../career-managers-flow";
import { expect, launchApp, test } from "../fixtures";
import { captureScreen } from "./capture";

// Plan 52, V4 (#1762): the user has left Forge for Shoal. Inicio tells who
// took Forge, whose page shows the new manager, and the manager's trajectory.

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

test("AI managers after a change of club", async ({ playwright }, testInfo) => {
	test.setTimeout(120_000);
	const profileDir = testInfo.outputPath("profile");
	const launch = () =>
		launchApp(
			{ playwright },
			{ profileDir, systemLocale: "es-ES", env: { RIFT_E2E_CORE: "1" } },
		);
	let app = await launch();
	let id: unknown;
	try {
		await app.firstWindow();
		id = await playSeries(app, 1);
	} finally {
		await app.close();
	}
	offerOfShoal(join(profileDir, "careers", `${id}.sqlite`));

	app = await launch();
	try {
		const page = await app.firstWindow();
		await page.setViewportSize({ width: 1366, height: 768 });
		await page.emulateMedia({ reducedMotion: "reduce" });
		await enterCareer(app, () =>
			page
				.getByRole("region", { name: "Carrera" })
				.getByRole("button", { name: "Continuar" })
				.click(),
		);
		await page.getByRole("button", { name: / te ofrece su banquillo/ }).click();
		await page.getByRole("button", { name: "Ver la oferta" }).click();
		await page
			.getByRole("button", { name: "Aceptar la oferta de Shoal" })
			.click();
		await page.getByRole("button", { name: "Aceptar oferta" }).click();
		await page
			.getByRole("dialog", { name: "Reunión con la directiva" })
			.getByRole("button", { name: "Cerrar" })
			.click();
		await page
			.getByRole("complementary")
			.getByRole("button", { name: "Inicio", exact: true })
			.click();

		const news = page
			.getByRole("list", { name: "Avisos" })
			.getByRole("button", { name: "es el nuevo manager de Forge" });
		await expect(news).toBeVisible();
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-manager-news.png");

		await news.click();
		const strip = page.getByRole("region", { name: "Manager", exact: true });
		await expect(
			strip.getByRole("button", { name: "Ver trayectoria" }),
		).toBeVisible();
		await expect(page.getByRole("table", { name: "Plantilla" })).toBeVisible();
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-club-manager.png");

		await strip.getByRole("button", { name: "Ver trayectoria" }).click();
		await expect(
			page.getByRole("region", { name: "Clubes" }).getByText("Club actual"),
		).toBeVisible();
		await page.mouse.move(0, 0);
		await captureScreen(page, "career-manager-trajectory.png");
	} finally {
		await app.close();
	}
});
