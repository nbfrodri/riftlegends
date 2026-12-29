import type { Page } from "@playwright/test";
import { expect } from "./fixtures";

/**
 * «Continuar» until the pre-series of the user's series opens, past the
 * board's meeting at the start of the season.
 */
export async function toPreSeries(page: Page) {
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
