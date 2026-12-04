import { expect, test } from "./fixtures";

// Plan 28, N1 (#806), with the real core: «Nueva carrera» creates a career
// and opens its home, and with the largest league (LPL) the whole form fits
// the minimum window without scrolling.

test("creates a career from the menu and opens its home", async ({
	appWindow,
}) => {
	const menu = appWindow.getByRole("navigation", { name: "Main menu" });
	await menu
		.getByRole("region", { name: "Career" })
		.getByRole("button", { name: "New" })
		.click();
	await expect(
		appWindow.getByRole("heading", { name: "New career", level: 1 }),
	).toBeVisible();
	await appWindow.getByRole("textbox", { name: "Name" }).fill("E2E career");
	await expect(
		appWindow
			.getByRole("radiogroup", { name: /teams$/ })
			.getByRole("radio", { checked: true }),
	).toHaveCount(1);
	await appWindow.getByRole("button", { name: "Start" }).click();
	await expect(
		appWindow.getByRole("heading", { name: "Home", level: 1 }),
	).toBeVisible();
	await appWindow.getByRole("button", { name: "Main menu" }).click();
	await menu
		.getByRole("region", { name: "Career" })
		.getByRole("button", { name: "Load" })
		.click();
	await expect(
		appWindow
			.getByRole("list", { name: "Saved careers" })
			.getByRole("listitem", { name: "E2E career" }),
	).toBeVisible();
});

test.describe("with the real content", () => {
	test.use({
		systemLocale: "es-ES",
		appEnv: { RIFT_E2E_CONTENT: "real" },
		seedAssetCache: true,
	});

	test("the LPL fits 1280×720 with the name, ironman and Empezar in view, and no choice of content", async ({
		appWindow,
	}) => {
		await appWindow.setViewportSize({ width: 1280, height: 720 });
		// The seeded cache lacks the official sounds and the network is off (#555).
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
		const lpl = appWindow.getByRole("radiogroup", { name: "Equipos de LPL" });
		await expect(lpl.getByRole("radio")).toHaveCount(14);
		for (const control of [
			appWindow.getByRole("textbox", { name: "Nombre" }),
			lpl,
			appWindow.getByRole("region", { name: "Lo que espera la directiva" }),
			appWindow.getByRole("radiogroup", { name: "Ironman" }),
			appWindow.getByRole("button", { name: "Empezar" }),
		])
			await expect(control).toBeInViewport({ ratio: 1 });
		// #989: the player always plays the real content.
		await expect(
			appWindow.getByRole("radiogroup", { name: "Contenido" }),
		).toHaveCount(0);
		expect(
			await appWindow
				.getByRole("main")
				.evaluate(
					(el) =>
						el.scrollWidth === el.clientWidth &&
						el.scrollHeight === el.clientHeight,
				),
		).toBe(true);
	});
});
