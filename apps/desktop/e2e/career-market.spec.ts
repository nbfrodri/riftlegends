import type { ElectronApplication, Locator, Page } from "@playwright/test";
import type {
	CareerFinances,
	CareerPlayerHonours,
	MarketOverview,
} from "@rift-legends/contracts";
import { enterCareer } from "./career-entry-flow";
import { expect, test } from "./fixtures";
import { FITS, measureCard } from "./player-card-fit";
import { careerWithStaff, misfits, windowScroll } from "./team-staff-flow";

declare const riftCore: { query(body: string): Promise<unknown> };

// Plan 17 market, A3, and plan 30, U8 (#1677, #1884): the header, the table and
// the cards of the market fit from the smallest window up, in both languages
// and currencies, with the longest things the header can say.

/** Main answers that every player has won five kinds of title, one ten times. */
const withManyHonours = (app: ElectronApplication) =>
	app.evaluate(() => {
		const query = riftCore.query.bind(riftCore);
		riftCore.query = async (body) => {
			const answer = (await query(body)) as { view: unknown };
			if (JSON.parse(body).kind !== "career.playerHonours") return answer;
			const view = answer.view as CareerPlayerHonours;
			const titles = (
				[
					["worlds", "Worlds", 2],
					["msi", "MSI", 2],
					["firstStand", "First Stand", 1],
					["league", "LCK", 10],
					["league", "LPL", 1],
				] as const
			).flatMap(([event, tournament, times]) =>
				Array.from({ length: times }, (_, index) => ({
					event,
					tournament,
					year: 2015 + index,
					competition: `${tournament} ${2015 + index}`,
					team: "Gen.G",
					club: "Gen.G",
				})),
			);
			return {
				...answer,
				view: {
					...view,
					real: { titles, lostFinals: [], awards: [], starterYears: [] },
					// The longest word that whoever won so much can have.
					today: { ...view.today, level: "known" },
					course: { ...view.course, direction: "down" },
				} satisfies CareerPlayerHonours,
			};
		};
	});

/**
 * Texts and arrows of the popularity that the honours cover, and whether all of
 * it is over the champions.
 */
const covered = (dialog: Locator, popularity: string) =>
	dialog.getByRole("region", { name: popularity }).evaluate((region) => {
		const honours = region.querySelectorAll('[data-slot="honour"]');
		const boxes = [...honours].map((el) => el.getBoundingClientRect());
		const won = region.querySelector("section");
		const others = [...region.querySelectorAll("h3, b, svg, li")].filter(
			(el) => !won?.contains(el),
		);
		const champions = region.parentElement?.parentElement?.nextElementSibling;
		return {
			overChampions:
				region.getBoundingClientRect().bottom <=
				(champions?.getBoundingClientRect().top ?? 0),
			honours: boxes.length,
			covered: others
				.filter((el) => {
					const r = el.getBoundingClientRect();
					return boxes.some(
						(box) =>
							box.left < r.right &&
							r.left < box.right &&
							box.top < r.bottom &&
							r.top < box.bottom,
					);
				})
				.map((el) => el.textContent || el.tagName),
		};
	});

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
					// The mark of a slot about to be free takes room too.
					importPlayers: [
						{ player: "Kiin" as never, handle: "Kiin", seasonsLeft: 1 },
					],
					imports: { starters: 2, max: 2 },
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

/** Headings and arrows, whichever sorts, and positions their column cuts. */
async function cutInTable(page: Page) {
	const table = page.getByRole("main").getByRole("table");
	const cut = new Set<string>();
	for (const header of await table.getByRole("columnheader").all()) {
		await header.getByRole("button").click();
		await expect(header).toHaveAttribute("aria-sort", /ending$/);
		const found = await table.evaluate((el) => {
			// The arrow's drawing leaves some air inside its own box.
			const air = 3;
			const headings = [...el.querySelectorAll("th")].filter((th) => {
				const box = th.getBoundingClientRect();
				const words = document.createRange();
				words.selectNodeContents(th.querySelector("button") ?? th);
				const arrow = th.querySelector("svg")?.getBoundingClientRect();
				return (
					words.getBoundingClientRect().right > box.right + air ||
					words.getBoundingClientRect().left < box.left ||
					(arrow && arrow.width < 12)
				);
			});
			const positions = [
				...el.querySelectorAll("td:nth-child(3) [data-cell-text]"),
			].filter((word) => {
				// A fraction of a pixel is enough for the ellipsis.
				const whole = document.createRange();
				whole.selectNodeContents(word);
				return (
					whole.getBoundingClientRect().width >
					word.getBoundingClientRect().width
				);
			});
			return [...headings, ...positions].map((part) => part.textContent ?? "");
		});
		for (const text of found) cut.add(text);
	}
	return [...cut];
}

/** How far the last thing in a position cell goes past its column. */
const pastPosition = (page: Page) =>
	page
		.getByRole("main")
		.locator("td:nth-child(3)")
		.evaluateAll((cells) =>
			Math.max(
				...cells.map(
					(cell) =>
						(cell.lastElementChild?.getBoundingClientRect().right ?? 0) -
						cell.getBoundingClientRect().right,
				),
			),
		);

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
	secondary,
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
		secondary: "Incluir posiciones secundarias",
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
		secondary: "Include secondary positions",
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
					await expect
						.poll(
							() =>
								main
									.getByRole("complementary", { name: /Filtros|Filters/ })
									.evaluate((el) => el.scrollHeight - el.clientHeight),
							`filters, ${at}`,
						)
						.toBe(0);
					await expect.poll(() => windowScroll(page), at).toBe(0);
				}
			};
			await sidebar.getByRole("button", { name: market }).click();
			await expect(main.getByRole("region", { name: header })).toBeVisible();
			await fits("as the career starts");
			await page.setViewportSize({ width: 1280, height: 720 });
			expect(await cutInTable(page)).toEqual([]);
			// Who only plays it as a second position says how well (plan 50, U3).
			const filters = main.getByRole("complementary");
			await filters.getByRole("button", { name: "Top", exact: true }).click();
			await filters.getByRole("button", { name: secondary }).click();
			await expect(
				main.locator("td", { hasText: /también Top|also Top/ }).first(),
			).toBeVisible();
			expect(await pastPosition(page)).toBeLessThanOrEqual(0);
			await filters.getByRole("button", { name: secondary }).click();
			await filters.getByRole("button", { name: "Top", exact: true }).click();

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
					.poll(() => measureCard(dialog), `card at ${width}x${height}`)
					.toEqual(FITS);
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
			const worst = main.getByRole("region", { name: header });
			for (const text of [
				/First Stand/,
				/por encima del tope|over the wage cap/,
				/faltan 2|2 missing/,
			])
				await expect(worst.getByText(text)).toBeVisible();
			await expect(worst.locator("svg.lucide-hourglass")).toBeVisible();
			await fits("with the longest header");
		} finally {
			await app.close();
		}
	});

// In Spanish, whose words are the longest (#2019).
test("a player who won five kinds of title fits in the card", async ({
	playwright,
}, testInfo) => {
	const { app, page } = await careerWithStaff(playwright, {
		profileDir: testInfo.outputPath("profile"),
		systemLocale: "es-ES",
		full: "Hanwha Life Esports",
		none: "Dplus Kia",
		keep: ["Gen.G"],
	});
	try {
		await withManyHonours(app);
		await page
			.getByRole("complementary")
			.first()
			.getByRole("button", { name: "Mercado" })
			.click();
		await page.getByRole("main").locator("tr[data-row-id]").first().click();
		const dialog = page.getByRole("dialog", { name: /Ficha de jugador/ });
		for (const [width, height] of [
			[1280, 720],
			[1366, 768],
			[1920, 1080],
		] as const) {
			const at = `at ${width}x${height}`;
			await page.setViewportSize({ width, height });
			await expect
				.poll(() => covered(dialog, "Popularidad"), at)
				.toEqual({ overChampions: true, honours: 5, covered: [] });
			await expect.poll(() => measureCard(dialog), at).toEqual(FITS);
		}
	} finally {
		await app.close();
	}
});
