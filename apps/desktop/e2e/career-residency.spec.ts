import type { ElectronApplication, Page } from "@playwright/test";
import type {
	CareerOverview,
	MarketOverview,
	MarketPlayers,
	Residency,
} from "@rift-legends/contracts";
import { enterCareer } from "./career-entry-flow";
import { expect, test } from "./fixtures";
import { misfits } from "./player-card-fit";
import {
	editedCareer,
	misfits as misfitsIn,
	windowScroll,
} from "./team-staff-flow";

declare const riftCore: { query(body: string): Promise<unknown> };

// Plan 52, part B (#2047): residency in the home, the card and the Market. It
// takes four seasons to earn, so main answers with a career that has them.

const RESIDENT = "Chovy";
/** In the seasons they lack: one and two. */
const IMPORTS = ["Kiin", "Canyon"] as const;

const fourSeasonsLater = (app: ElectronApplication) =>
	app.evaluate(
		(_, { resident, imports }) => {
			const query = riftCore.query.bind(riftCore);
			riftCore.query = async (body) => {
				const answer = (await query(body)) as { view: unknown };
				const { kind } = JSON.parse(body);
				const change = <View>(view: Partial<View>) => ({
					...answer,
					view: { ...(answer.view as View), ...view },
				});
				if (kind === "career.overview")
					return change<CareerOverview>({
						residents: [{ player: resident, handle: resident }] as never,
					});
				if (kind === "market.overview")
					return change<MarketOverview>({
						imports: { starters: imports.length, max: 2 },
						importPlayers: imports.map((handle, at) => ({
							player: handle as never,
							handle,
							seasonsLeft: at + 1,
						})),
					});
				if (kind !== "market.players") return answer;
				const residencies: Record<string, Residency> = {
					[resident]: { status: "resident", since: 2026 },
					...Object.fromEntries(
						imports.map((handle, at) => [
							handle,
							{ status: "import" as const, seasonsLeft: at + 1 },
						]),
					),
				};
				return {
					...answer,
					view: (answer.view as MarketPlayers).map((row) => ({
						...row,
						residency: residencies[row.player] ?? row.residency,
					})),
				};
			};
		},
		{ resident: RESIDENT, imports: [...IMPORTS] },
	);

for (const text of [
	{
		systemLocale: "es-ES",
		menu: "Menú principal",
		career: "Carrera",
		next: "Continuar",
		alerts: "Avisos",
		notice: `${RESIDENT} ya es residente`,
		since: /^Residencia: Residente desde 2026\./,
		lacks: /^Residencia: Importado: le faltan 2 temporadas\./,
		market: "Mercado",
		header: "Ventana y límites",
		imports: /^Titulares importados: 2 de 2 plazas\./,
		frees: `${IMPORTS[0]} dejará libre su plaza al completar otra temporada entera.`,
	},
	{
		systemLocale: "en-US",
		menu: "Main menu",
		career: "Career",
		next: "Continue",
		alerts: "Alerts",
		notice: `${RESIDENT} is now a resident`,
		since: /^Residency: Resident since 2026\./,
		lacks: /^Residency: Import: 2 seasons to go\./,
		market: "Market",
		header: "Window and limits",
		imports: /^Import starters: 2 of 2 slots\./,
		frees: `${IMPORTS[0]} will free their slot after one more full season.`,
	},
])
	test.describe(`residency in ${text.systemLocale}`, () => {
		let app: ElectronApplication;
		let page: Page;

		test.beforeEach(async ({ playwright }, testInfo) => {
			({ app, page } = await editedCareer(
				playwright,
				{
					profileDir: testInfo.outputPath("profile"),
					systemLocale: text.systemLocale,
				},
				() => {},
			));
			// A new session asks for everything again.
			await fourSeasonsLater(app);
			await page.getByRole("button", { name: text.menu }).click();
			await enterCareer(app, () =>
				page
					.getByRole("region", { name: text.career })
					.getByRole("button", { name: text.next })
					.click(),
			);
		});
		test.afterEach(() => app?.close());

		const cardFits = async () => {
			for (const [width, height] of [
				[1920, 1080],
				[1280, 720],
			] as const) {
				await page.setViewportSize({ width, height });
				await expect
					.poll(
						() => misfits(page.getByRole("dialog"), 6),
						`${width}x${height}`,
					)
					.toEqual([]);
			}
		};

		test("the notice of the home opens the card on what it tells", async () => {
			const dialog = page.getByRole("dialog");
			const notice = page
				.getByRole("list", { name: text.alerts })
				.getByRole("button", { name: text.notice });
			await expect(notice).toBeVisible();
			expect(await windowScroll(page)).toBe(0);
			await notice.click();
			// Locate a reason at this window size, then reopen without moving (#2134).
			const wedge = dialog.locator('[data-wedge="money"]');
			await wedge.hover();
			await expect(wedge).toHaveAttribute("data-lit", "true");
			await page.keyboard.press("Escape");
			await expect(notice).toBeFocused();
			await notice.press("Enter");
			await expect(dialog.locator('[data-wedge="money"]:hover')).toBeVisible();
			const residency = dialog.getByRole("img", { name: text.since });
			await expect(residency).toBeVisible();
			const box = await wedge.boundingBox();
			if (!box) throw new Error("Missing wheel wedge");
			await page.mouse.move(box.x + box.width / 2 + 3, box.y + box.height / 2);
			await expect(wedge).toHaveAttribute("data-lit", "true");
			await expect(residency).toBeHidden();
			await expect(
				dialog.getByRole("heading", { name: /^(Dinero|Money)$/ }),
			).toBeVisible();
			await page.mouse.move(0, 0);
			await expect(residency).toBeVisible();
			await cardFits();
			await page.keyboard.press("Escape");
			await expect(notice).toBeFocused();
		});

		test("the Market marks a slot about to be free, and an import's card", async () => {
			const dialog = page.getByRole("dialog");
			await page
				.getByRole("complementary")
				.first()
				.getByRole("button", { name: text.market })
				.click();
			const header = page.getByRole("region", { name: text.header });
			await expect.poll(() => misfitsIn(header)).toEqual([]);
			await header.getByRole("img", { name: text.imports }).hover();
			await expect(page.getByRole("tooltip")).toContainText(text.frees);

			// An import has the longest line of the card.
			await page.getByRole("searchbox").fill(IMPORTS[1]);
			// His name: the team in the middle of the row filters by it.
			await page
				.locator("tr[data-row-id]")
				.getByText(IMPORTS[1], { exact: true })
				.click();
			await page.mouse.move(0, 0);
			await dialog
				.getByRole("radio", { name: /Contrato|Contract/ })
				.check({ force: true });
			await expect(dialog.getByRole("img", { name: text.lacks })).toBeVisible();
			await cardFits();
		});
	});
