import type { Locator, Page } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
import { expect, test } from "./fixtures";
import { chooseLastSide, makeDraftMoves, recordCore } from "./quick-draft-flow";

// Plan 14, #816, with the real core: «Continuar» stops at the user's series
// and opens its pre-series (S1). «Jugar el draft» plays it with the draft
// flow; closed mid-draft, the career reopens at the same step, and its result
// goes back to Inicio (S2). «Que lo juegue el coach» opens the result of the
// series the coach played, and «Volver» goes to Inicio (S3).

test.use({ systemLocale: "es-ES", appEnv: { RIFT_E2E_CORE: "1" } });

const fits = (dialog: Locator) =>
	dialog.evaluate(
		(el) =>
			el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight,
	);

const button = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) =>
	page.getByRole("heading", { level: 1, name, exact: true });

/**
 * «Continuar» until the pre-series of the user's series opens, past the
 * board's meeting at the start of the season.
 */
async function toPreSeries(page: Page) {
	const sidebar = page.getByRole("complementary", { name: "Barra lateral" });
	const dialog = page.getByRole("dialog", { name: /^Tu serie contra / });
	const meeting = page.getByRole("dialog", {
		name: "Reunión con la directiva",
	});
	await sidebar.getByRole("button", { name: "Continuar" }).click();
	await expect(dialog.or(meeting)).toBeVisible({ timeout: 60_000 });
	// The board meets first at the start of the season (#817).
	if (await meeting.isVisible()) {
		await meeting.getByRole("button", { name: "Cerrar" }).click();
		await sidebar.getByRole("button", { name: "Continuar" }).click();
	}
	await expect(dialog).toBeVisible({ timeout: 60_000 });
	return dialog;
}

test("S1 to S3: the pre-series plays the draft or hands the series to the coach", async ({
	appWindow: page,
	electronApp,
}) => {
	test.setTimeout(240_000);
	await page.setViewportSize({ width: 1280, height: 720 });
	const core = await recordCore(electronApp);
	await page
		.getByRole("navigation", { name: "Menú principal" })
		.getByRole("region", { name: "Carrera" })
		.getByRole("button", { name: "Nueva" })
		.click();
	await page.getByRole("button", { name: "Siguiente" }).click();
	await page.getByRole("textbox", { name: "Nombre" }).fill("Previa");
	await enterCareer(electronApp, () => button(page, "Empezar").click());
	await expect(heading(page, "Inicio")).toBeVisible();

	// S1: the first meeting of the season, with both choices.
	let dialog = await toPreSeries(page);
	await expect(dialog.getByText("Cuerpo técnico rival")).toBeAttached();
	expect(await fits(dialog)).toBe(true);
	await expect(
		dialog.getByText("Primer enfrentamiento de la temporada."),
	).toBeVisible();
	await expect(dialog.getByText(/, Bo\d, fearless (hard|soft)$/)).toBeVisible();

	// S2: the draft flow, left mid-draft and reopened at the same step.
	await button(page, "Jugar el draft").click();
	await expect(heading(page, "Lado y orden")).toBeVisible();
	await chooseLastSide(page);
	const sided = await core.mark();
	await button(page, "Confirmar decisión").click();
	await button(page, "Ir al draft").click();
	await expect(heading(page, "Draft")).toBeVisible();
	await button(page, "Menú principal").click();
	await enterCareer(electronApp, () =>
		page
			.getByRole("navigation", { name: "Menú principal" })
			.getByRole("region", { name: "Carrera" })
			.getByRole("button", { name: "Continuar" })
			.click(),
	);
	await expect(heading(page, "Draft")).toBeVisible();
	await makeDraftMoves(page, undefined, { core, from: sided });
	await expect(heading(page, "Roles")).toBeVisible();
	await button(page, "Confirmar reparto").click();
	await expect(heading(page, "Plan de partida")).toBeVisible();
	await button(page, "Perfil de los equipos").click();
	const profile = page.getByRole("dialog", { name: "Perfil de los equipos" });
	await expect(profile.getByRole("img")).toHaveCount(8);
	expect(await fits(profile)).toBe(true);
	await page.keyboard.press("Escape");
	await expect(profile).toBeHidden();
	await button(page, "Jugar").click();
	await button(page, "Saltar al final").click();
	await button(page, "Ver resultado").click();
	await expect(heading(page, "Resultado")).toBeVisible();
	await button(page, "Volver a Inicio").click();
	await expect(heading(page, "Inicio")).toBeVisible();

	// S3: the coach plays the next one; its result, then Inicio.
	dialog = await toPreSeries(page);
	await dialog.getByRole("button", { name: "Que lo juegue el coach" }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(button(page, "Volver")).toBeVisible();
	await expect(page.getByText(/ contra .+$/).first()).toBeVisible();
	await button(page, "Volver").click();
	await expect(heading(page, "Inicio")).toBeVisible();
	await expect(
		page
			.getByRole("region", { name: "Últimas series", exact: true })
			.getByRole("button"),
	).toHaveCount(2);
});

test("#1035: «Continuar» leaves unplayed the series after the user's that day", async ({
	appWindow: page,
	electronApp,
}) => {
	test.setTimeout(180_000);
	await page
		.getByRole("navigation", { name: "Menú principal" })
		.getByRole("region", { name: "Carrera" })
		.getByRole("button", { name: "Nueva" })
		.click();
	await page.getByRole("button", { name: "Siguiente" }).click();
	await page.getByRole("textbox", { name: "Nombre" }).fill("Orden");
	await enterCareer(electronApp, () => button(page, "Empezar").click());
	await expect(heading(page, "Inicio")).toBeVisible();

	const dialog = await toPreSeries(page);
	await dialog.getByRole("button", { name: "Cerrar" }).click();
	await page
		.getByRole("complementary", { name: "Barra lateral" })
		.getByRole("button", { name: "Calendario" })
		.click();
	const today = page.getByRole("grid").locator('[aria-current="date"]');
	await expect(today.locator("[data-series]").first()).toBeVisible({
		timeout: 30_000,
	});
	// A played series opens its result, so it is a button; the others are not.
	const played = await today
		.locator("[data-series]")
		.evaluateAll((all) => all.map((series) => series.tagName === "BUTTON"));
	const waiting = played.indexOf(false);
	expect(waiting).toBeGreaterThanOrEqual(0);
	expect(played.length).toBeGreaterThan(waiting + 1);
	expect(played.slice(waiting)).not.toContain(true);
});
