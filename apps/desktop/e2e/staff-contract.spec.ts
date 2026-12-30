import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { closeMarketStops } from "./market-stop-flow";
import { misfits } from "./player-card-fit";
import { editedCareer } from "./team-staff-flow";

// Plan 29, hiring, U2 to U6 (#1944), with the real core and content: the
// contract in the card of someone of the staff fits from the smallest window
// up, and a sacked head coach is replaced by one of another club.

const words = {
	"es-ES": {
		market: "Mercado",
		contract: "Contrato",
		clause: "Pagar la cláusula",
		renew: "Renovar",
		renewFor: /^Renovar por/,
		release: "Despedir",
		releaseFor: /^Despedir por/,
		back: "Volver",
		post: "Puesto",
		salary: "Para él, al año",
		over: /^Pasas .* del tope de sueldos$/,
		meet: /^Darle /,
		change: "Cambiar la oferta",
		left: /tendrías ([\d.,]+)/,
		wages: /Sueldos ?([\d.,]+)/,
	},
	"en-US": {
		market: "Market",
		contract: "Contract",
		clause: "Pay the buyout",
		renew: "Renew",
		renewFor: /^Renew for/,
		release: "Sack",
		releaseFor: /^Sack for/,
		back: "Back",
		post: "Post",
		salary: "Salary, per year",
		over: /over your wage cap$/,
		meet: /^Give /,
		change: "Change the offer",
		left: /you would have \$([\d.,]+)/,
		wages: /Wages ?\$([\d.,]+)/,
	},
} as const;
type Words = (typeof words)[keyof typeof words];

const OWN = "Ryu";
const RIVAL = "Mata";

/** The contract of whoever is opened from the Staff view of the market. */
function cardOf(page: Page, text: Words) {
	const dialog = page.getByRole("dialog");
	const button = (name: string | RegExp) =>
		dialog.getByRole("button", { name, exact: true });
	const showContract = async () => {
		await dialog.getByText(text.contract, { exact: true }).click();
		await expect(dialog.getByRole("region").first()).toBeVisible();
	};
	const open = async (name: string) => {
		await page.getByRole("searchbox").fill(name);
		await page.locator("tr[data-row-id]", { hasText: name }).first().click();
		await showContract();
	};
	const pay = async (figure: string) => {
		const field = dialog.getByRole("textbox", { name: text.salary });
		await field.fill(figure);
		await field.press("Enter");
	};
	return { dialog, button, open, pay };
}

const goTo = (page: Page, name: string) =>
	page
		.getByRole("complementary")
		.first()
		.getByRole("button", { name, exact: true })
		.click();

for (const [systemLocale, text] of Object.entries(words))
	test(`the contract of the staff fits in ${systemLocale}`, async ({
		playwright,
	}, testInfo) => {
		const { app, page } = await editedCareer(
			playwright,
			{ profileDir: testInfo.outputPath("profile"), systemLocale },
			() => {},
		);
		try {
			const { dialog, button, open, pay } = cardOf(page, text);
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
			await goTo(page, text.market);
			await page.getByRole("radio", { name: "Staff" }).check({ force: true });
			await open(RIVAL);
			await fits("what can be done with another club's");
			await button(text.clause).click();
			await expect(
				dialog.getByRole("combobox", { name: text.post }),
			).toBeFocused();
			await fits("an offer");
			// Far beyond the cap, with the longest figures and reasons.
			await pay("12345678");
			await expect(dialog.getByText(text.over)).toBeVisible();
			await expect(button(text.clause)).toBeDisabled();
			await fits("an offer over the cap");
			await close();

			await open(OWN);
			await fits("what can be done with the user's own");
			await button(text.renew).click();
			await expect(button(text.renewFor)).toBeVisible();
			await fits("a renewal");
			await button(text.back).click();
			await button(text.release).click();
			await expect(button(text.releaseFor)).toBeVisible();
			await fits("sacking");
			await button(text.back).click();

			await button(text.renew).click();
			await pay("150000");
			await button(text.renewFor).click();
			await expect(button(text.meet)).toBeVisible();
			await fits("an answer that asks for more");
			// What it leaves for wages counts the cap of the league, as the form does.
			const figure = async (what: RegExp) =>
				what.exec((await dialog.textContent()) ?? "")?.[1];
			const asked = (await button(text.meet).textContent()) ?? "";
			await expect.poll(() => figure(text.left)).toBeDefined();
			const left = await figure(text.left);
			await button(text.change).click();
			await pay(asked.replace(/\D/g, ""));
			await expect.poll(() => figure(text.wages)).toBe(left);
			await close();
		} finally {
			await app.close();
		}
	});

test("a sacked head coach is replaced and the new one is there for the next series", async ({
	playwright,
}, testInfo) => {
	test.setTimeout(120_000);
	const text = words["es-ES"];
	const { app, page } = await editedCareer(
		playwright,
		{ profileDir: testInfo.outputPath("profile"), systemLocale: "es-ES" },
		() => {},
	);
	try {
		const { dialog, button, open, pay } = cardOf(page, text);
		const post = page.getByRole("combobox", { name: "Head coach" });
		await goTo(page, "Staff");
		await expect(post).toContainText(OWN);
		await goTo(page, text.market);
		await page.getByRole("radio", { name: "Staff" }).check({ force: true });

		// Both with the keyboard.
		await open(OWN);
		await button(text.release).focus();
		await page.keyboard.press("Enter");
		await button(text.releaseFor).focus();
		await page.keyboard.press("Enter");
		const told = dialog.getByRole("status").first();
		await expect(told).toHaveText(`${OWN} se queda sin club`);
		await page.keyboard.press("Escape");

		// The empty post leads to the candidates for it (U5).
		await goTo(page, "Staff");
		await expect(post).toContainText("Vacío");
		await page
			.getByRole("button", { name: "Ver candidatos a Head coach" })
			.click();
		await expect(
			page.getByRole("radiogroup", { name: text.post }).getByRole("radio", {
				name: /^Head coach/,
			}),
		).toBeChecked();
		await open(RIVAL);
		await button(text.clause).focus();
		await page.keyboard.press("Enter");
		await expect(
			dialog.getByRole("combobox", { name: text.post }),
		).toContainText("Head coach");
		await pay("0,6");
		await expect(button(text.clause)).toBeEnabled();
		await page.keyboard.press("Enter");
		await expect(told).toHaveText(`${RIVAL} firma contigo`);
		await page.keyboard.press("Escape");
		await goTo(page, "Staff");
		await expect(post).toContainText(RIVAL);

		// Up to the club's next series, past the board's meeting and the market.
		const goOn = page
			.getByRole("complementary")
			.first()
			.getByRole("button", { name: "Continuar", exact: true });
		const meeting = page.getByRole("dialog", {
			name: "Reunión con la directiva",
		});
		const series = page.getByRole("dialog", { name: /^Tu serie contra / });
		const date = page.getByRole("complementary").locator("time");
		await closeMarketStops(page);
		await goOn.click();
		await expect(meeting).toBeVisible();
		await page.keyboard.press("Escape");
		while (!(await series.isVisible())) {
			const last = await date.getAttribute("datetime");
			await goOn.click();
			await expect(date).not.toHaveAttribute("datetime", last ?? "", {
				timeout: 60_000,
			});
			await expect(goOn).toHaveAttribute("aria-disabled", "false");
		}
		await series
			.getByRole("button", { name: "Que lo juegue el coach" })
			.click();
		await expect(
			page.getByRole("button", { name: "Volver", exact: true }),
		).toBeVisible({ timeout: 60_000 });
		await goTo(page, "Staff");
		await expect(post).toContainText(RIVAL);
	} finally {
		await app.close();
	}
});
