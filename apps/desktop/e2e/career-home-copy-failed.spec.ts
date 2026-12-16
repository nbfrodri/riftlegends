import { chmodSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
import { expect, test } from "./fixtures";

// #1367: the warning of a failed monthly copy sits next to Home's title. In
// Spanish it wraps onto two or three lines, and Home must still fit 1280×720
// without page scroll. The copy fails for real: the career's backups folder
// is read-only, so its reason is the disk's (`read-only`). Windows does not
// make a folder read-only with its mode, and root writes anyway.

test.use({ systemLocale: "es-ES", appEnv: { RIFT_E2E_CORE: "1" } });
test.skip(
	process.platform === "win32" || process.getuid?.() === 0,
	"A folder's mode keeps no writer out here",
);

/** No page scroll, as in `career-home.spec.ts`: only boxes that can scroll. */
const fits = (page: Page) =>
	page.getByRole("heading", { name: "Inicio", level: 1 }).evaluate((h) => {
		const scrolls = (el: Element) => {
			if (el === document.scrollingElement) return true;
			const { overflowX, overflowY } = getComputedStyle(el);
			return ![overflowX, overflowY].every((o) => o === "visible");
		};
		for (let el = h.parentElement; el; el = el.parentElement)
			if (
				scrolls(el) &&
				(el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)
			)
				return false;
		return true;
	});

test("Home fits 1280×720 with the warning of a failed monthly copy, in Spanish", async ({
	appWindow,
	electronApp,
}, testInfo) => {
	await appWindow.setViewportSize({ width: 1280, height: 720 });
	await appWindow
		.getByRole("navigation", { name: "Menú principal" })
		.getByRole("region", { name: "Carrera" })
		.getByRole("button", { name: "Nueva" })
		.click();
	await appWindow.getByRole("button", { name: "Siguiente" }).click();
	await appWindow.getByRole("textbox", { name: "Nombre" }).fill("Copias");
	await enterCareer(electronApp, () =>
		appWindow.getByRole("button", { name: "Empezar" }).click(),
	);
	await expect(
		appWindow.getByRole("heading", { name: "Inicio", level: 1 }),
	).toBeVisible();

	// The career's copies can no longer be written.
	const listed = await appWindow.evaluate(() =>
		window.riftlegends.careers.list(),
	);
	if (!listed.ok) throw new Error(JSON.stringify(listed));
	const [career] = listed.careers;
	if (!career) throw new Error("No career");
	const backups = join(
		testInfo.outputPath("profile"),
		"careers",
		"backups",
		career.id,
	);
	mkdirSync(backups, { recursive: true });
	chmodSync(backups, 0o555);

	try {
		const sidebar = appWindow.getByRole("complementary", {
			name: "Barra lateral",
		});
		await sidebar.getByRole("button", { name: "Ajustes" }).click();
		await appWindow.getByRole("tab", { name: "Partida" }).click();
		await appWindow
			.getByRole("radiogroup", { name: "Al llegar tu serie" })
			.getByText("Simular", { exact: true })
			.click();
		await appWindow.getByRole("button", { name: "Volver" }).click();

		// Continue, closing what stops it, until a new month's copy fails.
		const home = appWindow.getByRole("main");
		const warning = home
			.getByRole("status")
			.filter({ hasText: "No se pudo hacer la copia de este mes." });
		const dialogs = appWindow.getByRole("dialog");
		for (;;) {
			for (const dialog of await dialogs.all())
				await dialog.getByRole("button", { name: "Cerrar" }).click();
			await sidebar.getByRole("button", { name: "Continuar" }).click();
			// A stop opens a dialog a moment after the run ends: wait for it, or
			// for the warning, before acting again.
			await expect(warning.or(dialogs).first()).toBeVisible({
				timeout: 60_000,
			});
			if (await warning.isVisible()) break;
		}
		await expect(sidebar.getByRole("button", { name: "Parar" })).toHaveCount(
			0,
			{ timeout: 60_000 },
		);
		for (const dialog of await appWindow.getByRole("dialog").all())
			await dialog.getByRole("button", { name: "Cerrar" }).click();
		await expect(warning).toBeVisible();
		await expect(
			home.getByRole("region", { name: /^Clasificación/ }).getByRole("row"),
		).not.toHaveCount(0);

		expect(await fits(appWindow)).toBe(true);
		const shot = process.env.RIFT_COPY_FAILED_SHOT;
		if (shot) await appWindow.screenshot({ path: shot });
	} finally {
		chmodSync(backups, 0o755);
	}
});
