import type { Page } from "@playwright/test";
import { expectToFit } from "./fit";
import { expect, test } from "./fixtures";
import { editedCareer } from "./team-staff-flow";

// Plan 58, U3 (#2118), with the real core and the keyboard: a search for a mid
// is ordered, the career goes on until it is back and, from the mail, its list
// leads to an offer in two steps.

/** Goes on, past the meeting of the board, until a list stops the career. */
async function untilBack(page: Page) {
	const back = page
		.getByRole("dialog")
		.filter({ hasText: "Vuelven de buscar" });
	const other = page.getByRole("dialog").filter({ hasNot: back });
	const next = page
		.getByRole("complementary")
		.getByRole("button", { name: "Continuar", exact: true });
	await expect(async () => {
		if (await back.isVisible()) return;
		if (await other.isVisible())
			await other.getByRole("button", { name: "Cerrar" }).press("Enter");
		else await next.press("Enter", { timeout: 1_000 });
		await expect(back).toBeVisible({ timeout: 500 });
	}).toPass();
	return back;
}

test("a search is ordered, waited for and answered with an offer", async ({
	playwright,
}, info) => {
	test.setTimeout(180_000);
	const { app, page } = await editedCareer(
		playwright,
		{
			profileDir: info.outputPath("profile"),
			systemLocale: "es-ES",
			// Its market is still open when whoever goes is back.
			team: "G2 Esports",
		},
		() => {},
	);
	const section = (name: RegExp) =>
		page.getByRole("complementary").getByRole("button", { name });
	try {
		await section(/^Mercado$/).press("Enter");
		await page
			.getByRole("button", { name: "Encargar búsqueda" })
			.press("Enter");
		const order = page.getByRole("alertdialog", { name: "¿A quién buscas?" });
		const mid = order.getByRole("radio", { name: "Mid" });
		await mid.focus();
		await mid.press("Space");
		await expect(mid).toBeChecked();
		await expect(order.getByText(/^Vuelve el \d+ de /)).toBeVisible();
		const send = order.getByRole("button", { name: "Encargar" });
		await expectToFit(page, send);
		await send.press("Enter");
		await expect(order).toBeHidden();
		await expect(
			page.getByRole("region", { name: "Buscando" }).getByText("Busca Mid"),
		).toBeVisible();

		await section(/^Inicio$/).press("Enter");
		const stop = await untilBack(page);
		await stop.getByRole("button", { name: "Cerrar" }).press("Enter");
		await section(/^Correo/).press("Enter");
		await page
			.getByRole("list", { name: "Para leer" })
			.getByRole("button", { name: /nombres? para Mid/ })
			.press("Enter");
		await page.getByRole("button", { name: "Ver la lista" }).press("Enter");

		const list = page.getByRole("region", { name: /^Lista de Mid/ });
		// Whoever plays where the market has closed cannot be bought today.
		const contract = list
			.getByRole("listitem")
			.filter({ hasNotText: "no puede vender ahora" })
			.getByRole("button", { name: /^Contrato de/ })
			.first();
		await expectToFit(page, contract);
		await contract.press("Enter");
		const card = page.getByRole("dialog", { name: /^Ficha de/ });
		await card
			.getByRole("button", { name: "Ofrecer", exact: true })
			.press("Enter");
		await expect(card.getByRole("textbox").first()).toBeVisible();
	} finally {
		await app.close();
	}
});
