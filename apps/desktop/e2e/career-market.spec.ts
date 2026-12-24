import type { ElectronApplication, Page } from "@playwright/test";
import type { CareerFinances, MarketOverview } from "@rift-legends/contracts";
import { enterCareer } from "./career-entry-flow";
import { expect, test } from "./fixtures";
import { careerWithStaff, misfits, windowScroll } from "./team-staff-flow";

declare const riftCore: { query(body: string): Promise<unknown> };

// Plan 17 market, A3, and plan 30, U8 (#1677, #1884): the header, the table and
// the cards of the market fit from the smallest window up, in both languages
// and currencies, with the longest things the header can say.

/** Main answers with a club over its cap, short of players and locked. */
const withTheWorst = (app: ElectronApplication) =>
	app.evaluate(() => {
		const query = riftCore.query.bind(riftCore);
		riftCore.query = async (body) => {
			const answer = (await query(body)) as { view: unknown };
			const { kind } = JSON.parse(body);
			if (kind === "career.finances") {
				const view = answer.view as CareerFinances;
				return {
					...answer,
					view: {
						...view,
						wageLimit: { by: "league", cap: 8_500_000, left: -1_420_000 },
					},
				};
			}
			if (kind !== "market.overview") return answer;
			const view = answer.view as MarketOverview;
			return {
				...answer,
				view: {
					...view,
					lockedBy: "first-stand",
					limits: {
						...view.limits,
						roster: { players: 3, min: 5, max: 20 },
					},
				},
			};
		};
	});

/** How far the table scrolls sideways, which would hide its last column. */
const sideways = (page: Page) =>
	page
		.getByRole("main")
		.getByRole("table")
		.evaluate((table) => {
			const region = table.closest('[role="region"]');
			return region ? region.scrollWidth - region.clientWidth : Number.NaN;
		});

for (const {
	systemLocale,
	currency,
	market,
	header,
	value,
	menu,
	career,
	next,
	card,
} of [
	{
		systemLocale: "es-ES",
		currency: "usd",
		market: "Mercado",
		header: "Ventana y límites",
		value: "Valor",
		menu: "Menú principal",
		career: "Carrera",
		next: "Continuar",
		card: "Ficha de jugador",
	},
	{
		systemLocale: "en-US",
		currency: "eur",
		market: "Market",
		header: "Window and limits",
		value: "Value",
		menu: "Main menu",
		career: "Career",
		next: "Continue",
		card: "Player card",
	},
])
	test(`the Market fits from 1280x720 up in ${systemLocale}`, async ({
		playwright,
	}, testInfo) => {
		const { app, page } = await careerWithStaff(playwright, {
			profileDir: testInfo.outputPath("profile"),
			systemLocale,
			full: "Hanwha Life Esports",
			none: "Dplus Kia",
			keep: ["Gen.G"],
		});
		try {
			await page.evaluate(
				(chosen) => localStorage.setItem("riftlegends.currency", chosen),
				currency,
			);
			const sidebar = page.getByRole("complementary").first();
			const main = page.getByRole("main");
			const fits = async (what: string) => {
				for (const [width, height] of [
					[1280, 720],
					[1366, 768],
				] as const) {
					const at = `${what} at ${width}x${height}`;
					await page.setViewportSize({ width, height });
					await expect
						.poll(
							() => misfits(main.getByRole("region", { name: header })),
							`header, ${at}`,
						)
						.toEqual([]);
					await expect.poll(() => sideways(page), `table, ${at}`).toBe(0);
					await expect.poll(() => windowScroll(page), at).toBe(0);
				}
			};
			await sidebar.getByRole("button", { name: market }).click();
			await expect(main.getByRole("region", { name: header })).toBeVisible();
			await fits("as the career starts");

			await main.getByRole("columnheader", { name: value }).click();
			await main.locator("tr[data-row-id]").first().click();
			const dialog = page.getByRole("dialog", { name: new RegExp(card) });
			await expect(
				dialog.getByRole("img", { name: new RegExp(`^${value}: `) }),
			).toBeVisible();
			for (const [width, height] of [
				[1280, 720],
				[1366, 768],
			] as const) {
				await page.setViewportSize({ width, height });
				await expect
					.poll(
						() =>
							dialog.evaluate((el) => [
								el.scrollWidth - el.clientWidth,
								el.scrollHeight - el.clientHeight,
							]),
						`card at ${width}x${height}`,
					)
					.toEqual([0, 0]);
			}
			await page.keyboard.press("Escape");
			await expect(dialog).toBeHidden();

			// A new session asks for the money and the window again.
			await withTheWorst(app);
			await page.getByRole("button", { name: menu }).click();
			await enterCareer(app, () =>
				page
					.getByRole("region", { name: career })
					.getByRole("button", { name: next })
					.click(),
			);
			await sidebar.getByRole("button", { name: market }).click();
			await expect(
				main.getByRole("region", { name: header }).getByText(/First Stand/),
			).toBeVisible();
			await fits("with the longest header");
		} finally {
			await app.close();
		}
	});
