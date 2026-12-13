import type { ElectronApplication, Page } from "@playwright/test";
import { expect } from "./fixtures";

// #1490: the steps the loading screen of a career needs in the E2E and
// visual tests. Main's bridge (RIFT_E2E_CORE) holds `career.load` until the
// test lets it go, so the screen is seen without a race.

declare const riftCore: { send(body: string): Promise<unknown> };
declare const releaseCareerLoad: () => void;

/** Holds the next `career.load` the renderer sends, until it is released. */
export async function holdCareerLoad(app: ElectronApplication) {
	await app.evaluate(() => {
		const send = riftCore.send.bind(riftCore);
		let release = () => {};
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		Object.assign(globalThis, { releaseCareerLoad: release });
		riftCore.send = async (body: string) => {
			if ((JSON.parse(body) as { kind: string }).kind === "career.load")
				await held;
			return send(body);
		};
	});
	return () => app.evaluate(() => releaseCareerLoad());
}

/** Creates a career from the main menu and goes back to the menu. */
export async function careerInMenu(page: Page, name: string) {
	const tile = page
		.getByRole("navigation", { name: "Menú principal" })
		.getByRole("region", { name: "Carrera" });
	await tile.getByRole("button", { name: "Nueva" }).click();
	await page.getByRole("button", { name: "Siguiente" }).click();
	await page.getByRole("textbox", { name: "Nombre" }).fill(name);
	await page.getByRole("button", { name: "Empezar" }).click();
	await expect(
		page.getByRole("heading", { name: "Inicio", level: 1 }),
	).toBeVisible();
	await page.getByRole("button", { name: "Menú principal" }).click();
	return tile.getByRole("button", { name: "Continuar" });
}
