import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { misfits } from "./player-card-fit";
import { editedCareer, openSaved } from "./team-staff-flow";

// Plan 17, A1 to A4 (#1886): the form to offer, renew and pay the clause fits
// from the smallest window up, and a free agent goes from the first offer to
// the user's squad, with the app closed in between.

const words = {
	"es-ES": {
		currency: "usd",
		market: "Mercado",
		contract: "Contrato",
		offer: "Ofrecer",
		clause: "Pagar la cláusula",
		renew: "Renovar",
		renewFor: /^Renovar por/,
		fee: "Para su club",
		salary: "Para él, al año",
		over: /^Pasas .* del tope de sueldos$/,
	},
	"en-US": {
		currency: "eur",
		market: "Market",
		contract: "Contract",
		offer: "Make an offer",
		clause: "Pay the buyout",
		renew: "Renew",
		renewFor: /^Renew for/,
		fee: "For the club",
		salary: "Salary, per year",
		over: /over your wage cap$/,
	},
} as const;
type Words = (typeof words)[keyof typeof words];

/** The market, and the contract of whoever is opened from it. */
async function marketOf(page: Page, text: Pick<Words, "market" | "contract">) {
	await page
		.getByRole("complementary")
		.first()
		.getByRole("button", { name: text.market, exact: true })
		.click();
	const dialog = page.getByRole("dialog");
	const button = (name: string | RegExp) =>
		dialog.getByRole("button", { name, exact: true });
	const openRow = async (row: Locator) => {
		await row.click();
		await dialog.getByText(text.contract, { exact: true }).click();
		await expect(dialog.getByRole("region").first()).toBeVisible();
	};
	const open = async (handle: string) => {
		await page.getByRole("searchbox").fill(handle);
		await openRow(page.locator("tr[data-row-id]", { hasText: handle }).first());
	};
	const write = async (name: string, figure: string) => {
		const field = dialog.getByRole("textbox", { name });
		await field.fill(figure);
		await field.press("Enter");
	};
	return { dialog, button, open, openRow, write };
}

for (const [systemLocale, text] of Object.entries(words))
	test(`the form of an offer fits in ${systemLocale}`, async ({
		playwright,
	}, testInfo) => {
		const { app, page } = await editedCareer(
			playwright,
			{
				profileDir: testInfo.outputPath("profile"),
				systemLocale,
				currency: text.currency,
			},
			() => {},
		);
		try {
			const { dialog, button, open, write } = await marketOf(page, text);
			const fits = async (what: string) => {
				for (const [width, height] of [
					[1920, 1080],
					[1280, 720],
				] as const) {
					await page.setViewportSize({ width, height });
					await expect
						.poll(() => misfits(dialog, 6), `${what} at ${width}x${height}`)
						.toEqual([]);
				}
			};
			const close = async () => {
				await page.keyboard.press("Escape");
				await expect(dialog).toBeHidden();
			};
			await open("Faker");
			await fits("what can be done with another club's");
			await close();

			await open("Painter");
			await button(text.offer).click();
			await expect(
				dialog.getByRole("slider", { name: text.fee }),
			).toBeFocused();
			await fits("a first offer");
			// Far beyond every limit, with the longest figures and reasons.
			await write(text.salary, "12345678");
			await expect(dialog.getByText(text.over)).toBeVisible();
			await expect(button(text.offer)).toBeDisabled();
			await fits("an offer over the cap");
			await close();

			await open("Chovy");
			await fits("what can be done with the user's own");
			await button(text.renew).click();
			await expect(button(text.renewFor)).toBeVisible();
			await fits("a renewal");
			await close();
		} finally {
			await app.close();
		}
	});

test("a free agent is offered, asks for more and joins the squad", async ({
	playwright,
}, testInfo) => {
	const text = words["es-ES"];
	const launch = {
		profileDir: testInfo.outputPath("profile"),
		systemLocale: "es-ES",
		currency: text.currency,
	};
	let { app, page } = await editedCareer(playwright, launch, () => {});
	let handle = "";
	try {
		const { dialog, button, openRow, write } = await marketOf(page, text);
		await page.getByRole("button", { name: "Libres", exact: true }).click();
		const row = page.locator("tr[data-row-id]").first();
		await openRow(row);
		const title = await dialog.getByRole("region").first().textContent();
		handle = /^(.*?) y Gen\.G/.exec(title ?? "")?.[1] ?? "";
		expect(handle).not.toBe("");

		// All of it with the keyboard: the figure is taken, and then sent.
		await button(text.offer).focus();
		await page.keyboard.press("Enter");
		await write(text.salary, "20000");
		await expect(button(text.offer)).toBeEnabled();
		await page.keyboard.press("Enter");
		const told = dialog.getByRole("status").first();
		await expect(told).toContainText(`${handle} pide`);
		await expect(told).toBeFocused();

		// Twice what he asks for.
		const asked = /pide ([\d.]+)/.exec((await told.textContent()) ?? "")?.[1];
		const raised = 2 * Number(asked?.replaceAll(".", ""));
		await button("Cambiar la oferta").click();
		await expect(dialog.getByText("Ronda 2 de 3")).toBeVisible();
		await write(text.salary, `${raised}`);
		await button("Volver a ofrecer").click();
		await expect(told).toHaveText(`${handle} se lo piensa`);
		await expect(button("Retirar la oferta")).toBeVisible();
	} finally {
		await app.close();
	}

	({ app, page } = await openSaved(playwright, launch));
	try {
		const { dialog, button, open } = await marketOf(page, text);
		await open(handle);
		await expect(button("Retirar la oferta")).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
		const sidebar = page.getByRole("complementary").first();
		await sidebar.getByRole("button", { name: "Inicio", exact: true }).click();
		await page
			.getByRole("button", { name: "Continuar", exact: true })
			.first()
			.click();
		await sidebar
			.getByRole("button", { name: "Plantilla", exact: true })
			.click();
		await expect(
			page.getByRole("main").getByText(handle).first(),
		).toBeVisible();
	} finally {
		await app.close();
	}
});
