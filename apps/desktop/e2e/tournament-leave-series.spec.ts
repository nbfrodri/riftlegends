import { expect, test } from "./fixtures";
import { chooseLastSide, makeDraftMoves, recordCore } from "./quick-draft-flow";

// #2254, with the real core at 1280×720: Ajustes and the main menu leave the
// user's final of a tournament at every step and come back to it, the menu
// after asking; nothing tells its winner before the user has watched it.

test.use({ systemLocale: "es-ES", appEnv: { RIFT_E2E_CORE: "1" } });

test("a tournament final goes on where it was left at each step", async ({
	appWindow: page,
	electronApp,
}) => {
	test.setTimeout(240_000);
	await page.setViewportSize({ width: 1280, height: 720 });
	const core = await recordCore(electronApp);
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	const heading = (name: string) =>
		page.getByRole("heading", { level: 1, name, exact: true });
	const choose = async (combobox: string, option: string) => {
		await page.getByRole("combobox", { name: combobox }).click();
		await page.getByRole("option", { name: option, exact: true }).click();
	};
	const menu = button("Menú principal");
	const dialog = page.getByRole("alertdialog", {
		name: "¿Salir al menú principal?",
	});
	const clock = page.getByRole("timer", { name: "Reloj de partida" });
	const champion = page.getByText("Campeón de Torneo personalizado");
	const throughSettings = async () => {
		await button("Ajustes").click();
		await expect(heading("Ajustes")).toBeVisible();
		await expect(page.getByRole("alertdialog")).toHaveCount(0);
		await button("Volver").click();
	};
	const throughMenu = async (place: string) => {
		await menu.click();
		await expect(dialog).toHaveAccessibleDescription(
			`Seguirás en ${place} del mapa 1. Si cierras la app, el torneo se pierde.`,
		);
		await dialog.getByRole("button", { name: "Salir al menú" }).click();
		await button("Torneo").click();
	};
	/** Leaves the step both ways and finds it again. */
	const leaveAndReturn = async (title: string, place: string) => {
		await expect(heading(title)).toBeVisible();
		await throughSettings();
		await expect(heading(title)).toBeVisible();
		await throughMenu(place);
		await expect(heading(title)).toBeVisible();
	};

	await button("Torneo").click();
	await choose("Bloque", "Eliminación simple");
	for (const n of [8, 7, 6, 5, 4, 3])
		await button(`Quitar equipo ${n}`).click();
	const mine =
		(await page.getByRole("combobox", { name: "Equipo 1" }).textContent()) ??
		"";
	await choose("Mi equipo", mine);
	await button("Empezar torneo").click();
	// Nothing is being played yet: the menu does not ask.
	await expect(heading("Torneo personalizado")).toBeVisible();
	await menu.click();
	await expect(dialog).toHaveCount(0);
	await button("Torneo").click();
	await button("Jugar día").click();
	await button("Jugar mi serie").click();

	await leaveAndReturn("Lado y orden", "la elección de lado y orden");
	await chooseLastSide(page);
	const from = await core.mark();
	await button("Confirmar decisión").click();
	await button("Ir al draft").click();
	await leaveAndReturn("Draft", "el draft");
	await makeDraftMoves(page, undefined, { core, from });
	await leaveAndReturn("Roles", "el reparto de roles");
	await button("Confirmar reparto").click();
	await leaveAndReturn("Plan de partida", "el plan de partida");

	// «Seguir jugando», focused first, and Escape change nothing.
	for (const key of ["Enter", "Escape"]) {
		await menu.press("Enter");
		await expect(button("Seguir jugando")).toBeFocused();
		await page.keyboard.press(key);
		await expect(dialog).toHaveCount(0);
		await expect(menu).toBeFocused();
	}

	// The replay waits behind Ajustes; the menu starts the game again.
	await button("Jugar").click();
	await expect(clock).not.toHaveText("00:00");
	await button("Pausar").click();
	const second = await clock.innerText();
	await throughSettings();
	await expect(button("Reanudar")).toBeVisible();
	await expect(clock).toHaveText(second);
	await throughMenu("el inicio");
	await expect(button("Pausar")).toBeVisible();
	await expect(clock).toHaveText(/^00:/);
	await expect(champion).toHaveCount(0);

	await button("Saltar al final").click();
	await button("Ver resultado").click();
	await expect(heading("Resultado")).toBeVisible();
	await throughSettings();
	await expect(heading("Resultado")).toBeVisible();
	await menu.click();
	await expect(dialog).toHaveCount(0);
	await button("Torneo").click();
	await button("Volver al torneo").click();
	await expect(champion).toBeVisible();
});
