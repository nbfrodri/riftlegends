import { expect, test } from "./fixtures";
import { editedCareer, misfits, windowScroll } from "./team-staff-flow";

// The sporting director (plan 30, U4; #1621), with the real core and content:
// the instructions in Staff, handing a renewal over beside its offer and what
// comes of it, from the smallest window up.

const words = {
	"es-ES": {
		market: "Mercado",
		contract: "Contrato",
		post: "Director deportivo",
		instructions: "Instrucciones del director",
		salary: "Sueldo máximo",
		save: "Guardar",
		renew: "Renovar",
		delegate: "Que negocie el director",
		start: "Encargárselo",
		stopped: "Pide más que tu sueldo máximo",
		goOn: "Que siga el director",
		noLimit: "Sin límite",
		closed: /Lo ha cerrado /,
		talks: /Negociaciones/,
		offered: /^.*Ofreció .*$/,
	},
	"en-US": {
		market: "Market",
		contract: "Contract",
		post: "Sporting director",
		instructions: "Director's instructions",
		salary: "Top salary",
		save: "Save",
		renew: "Renew",
		delegate: "Let the director negotiate",
		start: "Hand it over",
		stopped: "They ask for more than your top salary",
		goOn: "Let the director go on",
		noLimit: "No limit",
		closed: /Closed by /,
		talks: /Negotiations/,
		offered: /^.* offered .*$/,
	},
} as const;

const PLAYER = "Canyon";

for (const [systemLocale, text] of Object.entries(words))
	test(`the director negotiates within the user's instructions in ${systemLocale}`, async ({
		playwright,
	}, testInfo) => {
		const { app, page } = await editedCareer(
			playwright,
			{ profileDir: testInfo.outputPath("profile"), systemLocale },
			() => {},
		);
		try {
			const dialog = page.getByRole("dialog");
			const button = (name: string) =>
				dialog.getByRole("button", { name, exact: true });
			const goTo = (name: string) =>
				page
					.getByRole("complementary")
					.first()
					.getByRole("button", { name, exact: true })
					.click();
			const fits = async (what: string) => {
				for (const [width, height] of [
					[1920, 1080],
					[1280, 720],
				] as const) {
					await page.setViewportSize({ width, height });
					await expect
						.poll(() => misfits(dialog), `${what} at ${width}x${height}`)
						.toEqual([]);
				}
			};
			await goTo("Staff");
			await page.getByRole("combobox", { name: text.post }).click();
			await page.getByRole("option").nth(1).click();
			await page.getByRole("button", { name: text.instructions }).click();
			await fits("the instructions");
			await dialog.getByRole("textbox", { name: text.salary }).fill("900000");
			await button(text.save).click();
			await expect(dialog).toBeHidden();
			expect(await windowScroll(page)).toBe(0);

			await goTo(text.market);
			await page.getByRole("searchbox").fill(PLAYER);
			await page
				.locator("tr[data-row-id]", { hasText: PLAYER })
				.first()
				.click();
			await dialog.getByText(text.contract, { exact: true }).click();
			await button(text.renew).click();
			await button(text.delegate).click();
			await fits("handing it over");
			await button(text.start).click();
			await expect(dialog.getByText(text.stopped)).toBeVisible();
			await fits("the director stopped");

			await button(text.goOn).click();
			const limit = dialog.getByRole("slider", { name: text.salary });
			await expect(limit).toBeFocused();
			await page.keyboard.press("End");
			await expect(limit).toHaveAttribute("aria-valuetext", text.noLimit);
			await button(text.start).click();
			await expect(dialog.getByRole("status").first()).toHaveText(text.closed);
			await fits("the deal closed");
			await page.keyboard.press("Escape");

			await page
				.getByRole("radio", { name: text.talks })
				.check({ force: true });
			await expect(page.getByText(text.offered).first()).toBeVisible();
		} finally {
			await app.close();
		}
	});
