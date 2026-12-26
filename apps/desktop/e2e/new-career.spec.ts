import type { Locator } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
import { expect, test } from "./fixtures";

// Plan 28, N1 (#806) and §6 (#1506), with the real core: «Nueva carrera»
// picks the team, «Ajustes de la carrera» the name and settings, and
// «Empezar» creates the career and opens its home. With the largest league
// (LPL) each step fits the minimum window without scrolling.

test.use({ appEnv: { RIFT_E2E_CORE: "1" } });

test("creates a career from the menu and opens its home", async ({
	appWindow,
	electronApp,
}) => {
	const menu = appWindow.getByRole("navigation", { name: "Main menu" });
	await menu
		.getByRole("region", { name: "Career" })
		.getByRole("button", { name: "New" })
		.click();
	await expect(
		appWindow.getByRole("heading", { name: "New career", level: 1 }),
	).toBeVisible();
	const clubs = appWindow.getByRole("radiogroup", { name: /teams$/ });
	await expect(clubs.getByRole("radio", { checked: true })).toHaveCount(1);
	// The club chosen in the comparison is the one of the career (#2007).
	await appWindow.getByRole("button", { name: "Compare" }).click();
	const rival = clubs.getByRole("radio", { checked: true });
	const name = (await rival.getAttribute("aria-label"))?.split(",")[0] ?? "";
	await appWindow.getByRole("button", { name: "Choose this club" }).click();
	await appWindow.getByRole("button", { name: "Stop comparing" }).click();
	await expect(appWindow.getByRole("region", { name })).toBeVisible();
	await appWindow.getByRole("button", { name: "Next" }).click();
	await expect(
		appWindow.getByRole("heading", { name: "Career settings", level: 1 }),
	).toBeVisible();
	await expect(
		appWindow.getByRole("region", { name: "Chosen team" }),
	).toContainText(name);
	await appWindow.getByRole("textbox", { name: "Name" }).fill("E2E career");
	await enterCareer(electronApp, () =>
		appWindow.getByRole("button", { name: "Start" }).click(),
	);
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

test("J8: keeps the chosen settings when the career is reopened", async ({
	appWindow,
	electronApp,
}) => {
	const menu = appWindow.getByRole("navigation", { name: "Main menu" });
	const career = menu.getByRole("region", { name: "Career" });
	await career.getByRole("button", { name: "New" }).click();
	await appWindow.getByRole("button", { name: "Next" }).click();
	await appWindow.getByRole("textbox", { name: "Name" }).fill("Hardcore");
	for (const [setting, option] of [
		["Ironman", "Yes"],
		["Sacking and club changes", "No"],
	] as const)
		await appWindow
			.getByRole("radiogroup", { name: setting })
			.getByRole("radio", { name: option })
			.click();
	await enterCareer(electronApp, () =>
		appWindow.getByRole("button", { name: "Start" }).click(),
	);
	await expect(
		appWindow.getByRole("heading", { name: "Home", level: 1 }),
	).toBeVisible();
	await appWindow.getByRole("button", { name: "Main menu" }).click();
	await career.getByRole("button", { name: "Load" }).click();
	const row = appWindow
		.getByRole("list", { name: "Saved careers" })
		.getByRole("listitem", { name: "Hardcore" });
	await expect(row).toContainText("Ironman");
	await expect(row.getByRole("button", { name: "Backups" })).toHaveCount(0);
	await enterCareer(electronApp, () =>
		row.getByRole("button", { name: "Open" }).click(),
	);
	await expect(
		appWindow.getByRole("heading", { name: "Home", level: 1 }),
	).toBeVisible();
});

test.describe("with the real content", () => {
	test.use({
		systemLocale: "es-ES",
		appEnv: { RIFT_E2E_CONTENT: "real" },
		seedAssetCache: true,
	});

	test("each step fits 1280×720 with the LPL, and there is no choice of content", async ({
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
		const fits = async (controls: Locator[]) => {
			for (const control of controls)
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
		};
		await lpl.getByRole("radio").first().focus();
		const poster = appWindow.getByRole("list", { name: /^Titulares de / });
		await fits([
			lpl,
			poster,
			appWindow.getByRole("img", { name: /^Para sueldos/ }),
			appWindow.getByRole("button", { name: "Siguiente" }),
		]);
		// From the keyboard: the arrows move along the ladder (#2007).
		const before = await poster.getAttribute("aria-label");
		await appWindow.keyboard.press("ArrowRight");
		await expect(poster).not.toHaveAttribute("aria-label", before ?? "");
		await appWindow.getByRole("button", { name: "Comparar" }).click();
		await fits([
			lpl,
			appWindow.getByRole("region", { name: "Cara a cara" }),
			appWindow.getByRole("button", { name: "Elegir este club" }),
			appWindow.getByRole("button", { name: "Siguiente" }),
		]);
		// #2066: photos in proportion in any window, and nothing moves on comparing.
		const versus = appWindow.getByRole("region", { name: "Cara a cara" });
		const slots = versus.locator("[data-slot=photo]");
		for (const [width, height] of [
			[1920, 1080],
			[2560, 1440],
			[1366, 900],
			[1280, 720],
		] as const) {
			await appWindow.setViewportSize({ width, height });
			await fits([lpl, versus]);
			await expect(slots).toHaveCount(10);
			for (const slot of await slots.all()) {
				const box = await slot.boundingBox();
				const shape = (box?.height ?? 0) / (box?.width ?? 1);
				expect(shape, `${width}×${height}`).toBeGreaterThan(1.4);
				expect(shape, `${width}×${height}`).toBeLessThan(1.8);
			}
			const comparing = await lpl.boundingBox();
			await appWindow
				.getByRole("button", { name: "Dejar de comparar" })
				.click();
			await fits([lpl, poster]);
			expect(await lpl.boundingBox()).toEqual(comparing);
			await appWindow.getByRole("button", { name: "Comparar" }).click();
		}
		await appWindow.getByRole("button", { name: "Siguiente" }).click();
		await fits([
			appWindow.getByRole("region", { name: "Equipo elegido" }),
			appWindow.getByRole("textbox", { name: "Nombre" }),
			appWindow.getByRole("radiogroup", { name: "Ironman" }),
			appWindow.getByRole("radiogroup", { name: "Despido y cambios de club" }),
			appWindow.getByRole("button", { name: "Volver" }),
			appWindow.getByRole("button", { name: "Empezar" }),
		]);
	});
});
