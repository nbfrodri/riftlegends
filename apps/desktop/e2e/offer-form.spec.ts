import type { Page } from "@playwright/test";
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

/** The card of whoever is opened from the market, on his contract. */
function marketOf(page: Page, text: Pick<Words, "contract">) {
	const dialog = page.getByRole("dialog");
	const button = (name: string | RegExp) =>
		dialog.getByRole("button", { name, exact: true });
	const open = async (handle: string) => {
		await page.getByRole("searchbox").fill(handle);
		// On the name: a long club's button takes up the middle of the row.
		await page
			.locator("tr[data-row-id]", { hasText: handle })
			.first()
			.getByText(handle, { exact: true })
			.click();
		await dialog.getByText(text.contract, { exact: true }).click();
		await expect(dialog.getByRole("region").first()).toBeVisible();
	};
	const write = async (name: string, figure: string) => {
		const field = dialog.getByRole("textbox", { name });
		await field.fill(figure);
		await field.press("Enter");
	};
	return { dialog, button, open, write };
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
			const { dialog, button, open, write } = marketOf(page, text);
			await page
				.getByRole("complementary")
				.first()
				.getByRole("button", { name: text.market, exact: true })
				.click();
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
			await write(text.fee, "12345678");
			await write(text.salary, "12345678");
			await expect(dialog.getByText(text.over)).toBeVisible();
			// Kept at the clause, the offer pays it.
			await expect(button(text.clause)).toBeDisabled();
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

test("a free agent gets an offer, a better one and joins the squad", async ({
	playwright,
}, testInfo) => {
	// The app opens three times.
	test.setTimeout(120_000);
	const text = words["es-ES"];
	const launch = {
		profileDir: testInfo.outputPath("profile"),
		systemLocale: "es-ES",
		currency: text.currency,
	};
	let { app, page } = await editedCareer(
		playwright,
		// Seven of its players are on the bench: one can go.
		{ ...launch, team: "PaiN Gaming" },
		() => {},
	);
	let handle = "";
	try {
		const sidebar = page.getByRole("complementary").first();
		await sidebar.getByRole("button", { name: "Plantilla" }).click();
		const squad = page.getByRole("table", { name: "Plantilla" });
		await squad.getByRole("row").last().press("Enter");
		const { dialog, button, open, write } = marketOf(page, text);
		handle =
			(await dialog.getAttribute("aria-label"))?.replace(/^.*: /, "") ?? "";
		await dialog.getByText(text.contract, { exact: true }).click();
		await button("Rescindir").click();
		await button(/^Rescindir por/).click();
		const told = dialog.getByRole("status").first();
		await expect(told).toHaveText(`${handle} se queda sin club`);
		await page.keyboard.press("Escape");
		await expect(squad.getByText(handle)).toBeHidden();

		await sidebar.getByRole("button", { name: text.market }).click();
		await page.getByRole("button", { name: "Libres", exact: true }).click();
		await open(handle);
		// All of it with the keyboard: the figure is taken, and then sent.
		await button(text.offer).focus();
		await page.keyboard.press("Enter");
		await write(text.salary, "20000");
		await expect(button(text.offer)).toBeEnabled();
		await page.keyboard.press("Enter");
		await expect(told).toHaveText(`${handle} se lo piensa`);
		await expect(told).toBeFocused();

		// He can still choose another club: a better offer takes its place.
		await button("Cambiar la oferta").click();
		await expect(dialog.getByText("Ronda 2 de 3")).toBeVisible();
		await write(text.salary, "0,1");
		await button("Volver a ofrecer").click();
		await expect(told).toHaveText(`${handle} se lo piensa`);
		await expect(button("Retirar la oferta")).toBeVisible();
		await page.keyboard.press("Escape");
		// What it would cost is held in the header of the market.
		const header = page.getByRole("region", { name: "Ventana y límites" });
		await expect(header.getByText(/en ofertas$/).first()).toBeVisible();
		for (const width of [1920, 1280]) {
			await page.setViewportSize({ width, height: 720 });
			await expect
				.poll(() => header.evaluate((el) => el.scrollWidth - el.clientWidth))
				.toBe(0);
		}
		const shots = process.env.RIFT_OFFER_SHOTS;
		if (shots) {
			await page.screenshot({ path: `${shots}/6b-reservado.png` });
		}
	} finally {
		await app.close();
	}

	({ app, page } = await openSaved(playwright, launch));
	try {
		const { dialog, button, open } = marketOf(page, text);
		const sidebar = page.getByRole("complementary").first();
		await sidebar.getByRole("button", { name: text.market }).click();
		await open(handle);
		await expect(button("Retirar la oferta")).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
		// The board's meeting opens first, and then his answer stops the career in
		// Inicio, before the user's series (plan 17, P8).
		const goOn = sidebar.getByRole("button", {
			name: "Continuar",
			exact: true,
		});
		await goOn.click();
		const meeting = page.getByRole("dialog", {
			name: "Reunión con la directiva",
		});
		await expect(meeting).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(meeting).toBeHidden();
		const start = await sidebar.locator("time").getAttribute("datetime");
		await goOn.click();
		await expect(sidebar.locator("time")).not.toHaveAttribute(
			"datetime",
			start ?? "",
			{ timeout: 60_000 },
		);
		await expect(goOn).toBeEnabled();
		await expect(
			page.getByRole("heading", { level: 1, name: "Inicio" }),
		).toBeVisible();
		const news = page.getByRole("dialog", { name: "Novedades del mercado" });
		await expect(news).toContainText(handle);
		await expect(news).toContainText("Firma");
		await news.getByRole("button", { name: "Cerrar" }).click();
		await expect(page.getByRole("dialog")).toHaveCount(0);
		await sidebar.getByRole("button", { name: "Plantilla" }).click();
		await expect(
			page.getByRole("table", { name: "Plantilla" }).getByText(handle),
		).toBeVisible();
	} finally {
		await app.close();
	}
});

test("the offer names the broken pair and explains recovery by keyboard", async ({
	playwright,
}, testInfo) => {
	const { app, page } = await editedCareer(
		playwright,
		{
			profileDir: testInfo.outputPath("profile"),
			systemLocale: "es-ES",
			team: "T1",
		},
		() => {},
	);
	try {
		await page.setViewportSize({ width: 1280, height: 720 });
		const { dialog, open, button } = marketOf(page, words["es-ES"]);
		await page
			.getByRole("complementary")
			.first()
			.getByRole("button", { name: "Mercado", exact: true })
			.click();
		await open("Bin");
		await button("Ofrecer").press("Enter");
		const warning = dialog.getByRole("note", {
			name: /^Pierdes la química con Oner \(Jungla\)/,
		});
		await expect(warning).toBeVisible();
		await expect.poll(() => misfits(dialog, 6)).toEqual([]);
		await warning.focus();
		await expect(page.getByRole("tooltip")).toContainText(/series/);
	} finally {
		await app.close();
	}
});
