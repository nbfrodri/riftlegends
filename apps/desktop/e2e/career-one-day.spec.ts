import type { Page } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
import { expect, test } from "./fixtures";

// #1074, with the real core: «Un día» plays only the current day's series and
// stops, so the date goes up to the next day with series and no further; when
// the day holds the user's series, it stops there and opens its pre-series,
// like «Continuar».

test.use({ systemLocale: "es-ES", appEnv: { RIFT_E2E_CORE: "1" } });

const date = (page: Page) =>
	page.getByRole("complementary", { name: "Barra lateral" }).locator("time");

test("Un día advances one day at a time and stops at the user's series", async ({
	appWindow: page,
	electronApp,
}) => {
	test.setTimeout(240_000);
	await page
		.getByRole("navigation", { name: "Menú principal" })
		.getByRole("region", { name: "Carrera" })
		.getByRole("button", { name: "Nueva" })
		.click();
	await page.getByRole("button", { name: "Siguiente" }).click();
	await page.getByRole("textbox", { name: "Nombre" }).fill("Un día");
	await enterCareer(electronApp, () =>
		page.getByRole("button", { name: "Empezar", exact: true }).click(),
	);
	const sidebar = page.getByRole("complementary", { name: "Barra lateral" });
	const oneDay = sidebar.getByRole("button", { name: "Un día" });
	await expect(oneDay).toBeEnabled();
	const meeting = page.getByRole("dialog", {
		name: "Reunión con la directiva",
	});
	const series = page.getByRole("dialog", { name: /^Tu serie contra / });

	// The board meets first, as with «Continuar».
	await oneDay.click();
	await expect(meeting).toBeVisible();
	await meeting.getByRole("button", { name: "Cerrar" }).click();

	const start = await date(page).getAttribute("datetime");
	await oneDay.click();
	await expect(
		series.or(page.locator(`time[datetime]:not([datetime="${start}"])`)),
	).toBeVisible({ timeout: 60_000 });
	// The day's series are played and it stops: the button is free again.
	await expect(sidebar.getByRole("button", { name: "Parar" })).toHaveCount(0);

	// Day by day it reaches the user's series, on the day it is played.
	for (let days = 0; days < 60 && !(await series.isVisible()); days++) {
		const before = await date(page).getAttribute("datetime");
		await oneDay.click();
		await expect(
			series.or(page.locator(`time[datetime]:not([datetime="${before}"])`)),
		).toBeVisible({ timeout: 60_000 });
	}
	await expect(series).toBeVisible();
	const at = await date(page).getAttribute("datetime");
	await series.getByRole("button", { name: "Cerrar" }).click();
	// The series waits: the date stays on its day.
	await expect(date(page)).toHaveAttribute("datetime", at ?? "");
	await expect(
		sidebar.getByRole("button", { name: "Un día" }),
	).toHaveAccessibleDescription(/^Tu serie contra .+ está pendiente\.$/);
});
