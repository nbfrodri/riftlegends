import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { busyWindow, seedMarket } from "./market-seed";
import { editedCareer, windowScroll } from "./team-staff-flow";

// Plan 17, G1, G2, J3 and V1 with A3 (#1887, #1888): from the players to the
// negotiations and the moves, into the card of a row and back.

const words = {
	"es-ES": {
		currency: "usd",
		market: "Mercado",
		players: "Jugadores",
		talks: "Negociaciones",
		moves: "Movimientos",
		turn: "Te toca responder",
		over: "Cerradas en esta ventana",
		contract: "Contrato",
		dearest: /Aiming.*Mejoran en ADC(?!, y )/,
		decisive: /VicLa.*quieren ganar ya/,
		joins: "Llegan",
	},
	"en-US": {
		currency: "eur",
		market: "Market",
		players: "Players",
		talks: "Negotiations",
		moves: "Moves",
		turn: "Your turn",
		over: "Closed in this window",
		contract: "Contract",
		dearest: /Aiming.*They get better at ADC(?!, and )/,
		decisive: /VicLa.*they want to win now/,
		joins: "Arrivals",
	},
} as const;

/** Buttons and names whose text spills out or reads cut, but in a list. */
const cut = (page: Page) =>
	page
		.getByRole("main")
		.evaluate((main) =>
			[...main.querySelectorAll("button, button span, button b, p")]
				.filter(
					(el) =>
						!el.closest(".sr-only, [aria-hidden]") &&
						el.scrollWidth > el.clientWidth + 1 &&
						getComputedStyle(el).display !== "inline",
				)
				.map((el) => el.textContent),
		);

async function fits(page: Page) {
	for (const [width, height] of [
		[1920, 1080],
		[1280, 720],
	] as const) {
		await page.setViewportSize({ width, height });
		await expect.poll(() => cut(page), `${width}x${height}`).toEqual([]);
		expect(await windowScroll(page)).toBe(0);
	}
}

for (const [systemLocale, text] of Object.entries(words))
	test(`the negotiations and the moves lead to a card and back in ${systemLocale}`, async ({
		playwright,
	}, testInfo) => {
		const { app, page } = await editedCareer(
			playwright,
			{
				profileDir: testInfo.outputPath("profile"),
				systemLocale,
				currency: text.currency,
			},
			(file) => seedMarket(file, busyWindow),
		);
		try {
			const main = page.getByRole("main");
			const dialog = page.getByRole("dialog");
			const view = (name: string) => main.getByRole("radio", { name });
			await page
				.getByRole("complementary")
				.first()
				.getByRole("button", { name: text.market })
				.click();
			await main.getByRole("searchbox").fill("Faker");
			await expect(main.locator("tr[data-row-id]")).toHaveCount(1);

			await view(text.talks).check({ force: true });
			const turn = main.getByRole("region", { name: text.turn });
			await expect(turn.getByRole("button")).toHaveCount(2);
			await expect(
				main.getByRole("region", { name: text.over }).getByRole("button"),
			).toHaveCount(8);
			await fits(page);
			const row = turn.getByRole("button", { name: /^Painter/ });
			await row.focus();
			await page.keyboard.press("Enter");
			await expect(
				dialog.getByRole("radio", { name: text.contract }),
			).toBeChecked();
			await page.keyboard.press("Escape");
			await expect(row).toBeFocused();

			await view(text.moves).check({ force: true });
			const chosen = main.getByRole("button", { name: text.dearest }).last();
			await expect(chosen).toBeVisible();
			await expect(
				main.getByRole("button", { name: text.decisive }).first(),
			).toBeVisible();
			await fits(page);
			const face = main
				.getByRole("listitem", { name: "Gen.G", exact: true })
				.getByRole("list", { name: text.joins })
				.getByRole("button", { name: /^Minous/ });
			await face.focus();
			await page.keyboard.press("Enter");
			await expect(face).toHaveAttribute("aria-pressed", "true");
			const foot = main.getByRole("button", { name: /Minous .*Kiwoom DRX/ });
			await foot.click();
			await expect(
				dialog.getByRole("radio", { name: text.contract }),
			).toBeChecked();
			await page.keyboard.press("Escape");
			await expect(foot).toBeFocused();

			// The players are as they were left.
			await view(text.players).check({ force: true });
			await expect(main.getByRole("searchbox")).toHaveValue("Faker");
			await expect(main.locator("tr[data-row-id]")).toHaveCount(1);
		} finally {
			await app.close();
		}
	});
