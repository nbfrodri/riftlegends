import type { Locator } from "@playwright/test";
import { compareFour, teamLeaders } from "./database-stats-flow";
import { expect, test } from "./fixtures";
import { flagBaselineOffset } from "./flag-baseline";
import { hoverTooltip } from "./hover";
import { FITS, measureCard, misfits } from "./player-card-fit";

/**
 * Watches the scroll area of `card` in every frame. The returned function
 * stops and gives each state it was in: "fits", or the sizes that did not.
 */
async function recordScrollAreas(card: Locator) {
	const states = await card.evaluateHandle((element) => {
		const seen = new Set<string>();
		const watch = () => {
			const { scrollWidth, clientWidth, scrollHeight, clientHeight } = element;
			seen.add(
				scrollWidth > clientWidth || scrollHeight > clientHeight
					? `${scrollWidth}x${scrollHeight} in ${clientWidth}x${clientHeight}`
					: "fits",
			);
			if (element.isConnected) requestAnimationFrame(watch);
		};
		watch();
		return seen;
	});
	return () => states.evaluate((seen) => [...seen]);
}

test.describe("with the fictional set (test seam)", () => {
	test.use({ appEnv: { RIFT_E2E_CONTENT: "fictional" } });

	for (const [width, height] of [
		[1280, 720],
		[1366, 768],
	] as const) {
		test(`browses players, teams and staff at ${width}x${height}`, async ({
			appWindow,
		}) => {
			await appWindow.setViewportSize({ width, height });
			await appWindow
				.getByRole("navigation", { name: "Main menu" })
				.getByRole("button", { name: "Database" })
				.click();
			await expect(
				appWindow.getByRole("heading", { level: 1, name: "Database" }),
			).toBeVisible();
			await expect(appWindow.getByRole("status")).toHaveText(
				"40 of 40 players",
			);
			// Nothing scrolls but the table: the page fits the window.
			expect(
				await appWindow
					.getByRole("main")
					.evaluate(
						(el) =>
							el.scrollWidth === el.clientWidth &&
							el.scrollHeight === el.clientHeight,
					),
			).toBe(true);

			const panel = appWindow.getByRole("complementary", { name: "Filters" });
			await panel.getByRole("button", { name: "Mid" }).click();
			await expect(appWindow.getByRole("status")).toHaveText("8 of 40 players");
			// Plan 50: Nocto plays Top and also knows Mid (73) and Jungle (53).
			const secondary = panel.getByRole("button", {
				name: "Include secondary positions",
			});
			await secondary.click();
			await expect(appWindow.getByRole("status")).toHaveText("9 of 40 players");
			const nocto = appWindow.getByRole("row", { name: /Nocto/ });
			await expect(nocto).toContainText("also Mid, mastery 73");
			// The role column holds the note: no text is cut.
			expect(
				await nocto
					.getByRole("cell")
					.nth(3)
					.evaluate((el) => el.scrollWidth - el.clientWidth),
			).toBeLessThanOrEqual(0);
			await nocto.click();
			const noctoCard = appWindow.getByRole("dialog", {
				name: "Player card: Nocto",
			});
			const positions = noctoCard
				.getByRole("list", { name: "Positions" })
				.getByRole("listitem");
			await expect(positions).toHaveCount(3);
			const tops = await positions.evaluateAll((items) =>
				items.map((item) => Math.round(item.getBoundingClientRect().top)),
			);
			expect(new Set(tops).size).toBe(1);
			expect(
				await noctoCard.evaluate((el) => el.scrollHeight - el.clientHeight),
			).toBe(0);
			await appWindow.keyboard.press("Escape");
			await secondary.click();
			const row = appWindow.getByRole("row", { name: /Kilnara/ });
			await row.click();
			const card = appWindow.getByRole("dialog", {
				name: "Player card: Kilnara",
			});
			await expect(
				card.getByRole("list", { name: "Champion pool" }),
			).toBeVisible();
			await expect(card).toBeInViewport({ ratio: 1 });
			// Plan 34: the 25 attributes, five per area, fit without scrolling.
			await expect(card.locator("[data-wedge]")).toHaveCount(25);
			expect(await measureCard(card)).toEqual(FITS);
			await appWindow.keyboard.press("Escape");
			await expect(card).toBeHidden();
			await expect(row).toBeFocused();

			const tabs = appWindow.getByRole("radiogroup", { name: "Section" });
			await tabs.getByText("Teams").click();
			await expect(
				appWindow
					.getByRole("list", { name: "All teams" })
					.getByRole("heading", { level: 2 }),
			).toHaveCount(8);
			await tabs.getByText("Staff").click();
			await expect(
				appWindow.getByText("No matching staff members."),
			).toBeVisible();
		});
	}

	test("the nationality filter shows the flag of each country in the list and on the button", async ({
		appWindow,
	}) => {
		await appWindow.setViewportSize({ width: 1280, height: 720 });
		await appWindow
			.getByRole("navigation", { name: "Main menu" })
			.getByRole("button", { name: "Database" })
			.click();
		const panel = appWindow.getByRole("complementary", { name: "Filters" });
		const button = panel.getByRole("combobox", { name: "Nationality" });
		await button.click();
		const options = appWindow.getByRole("option");
		await expect(options.nth(2)).toBeVisible();
		const total = await options.count();
		for (let i = 1; i < total; i++)
			await expect(
				options.nth(i).locator("svg[aria-hidden='true']"),
			).toHaveCount(1);
		await options.nth(1).click();
		await expect(button.locator("svg[aria-hidden='true']")).not.toHaveCount(0);
		expect(
			await appWindow
				.getByRole("main")
				.evaluate((el) => el.scrollWidth <= el.clientWidth),
		).toBe(true);
	});

	for (const [width, height] of [
		[1280, 720],
		[1366, 768],
	] as const) {
		test(`the player card fills most of the content area at ${width}x${height}`, async ({
			appWindow,
		}) => {
			await appWindow.setViewportSize({ width, height });
			await appWindow
				.getByRole("navigation", { name: "Main menu" })
				.getByRole("button", { name: "Database" })
				.click();
			await appWindow.getByRole("row", { name: /Kilnara/ }).click();
			const card = appWindow.getByRole("dialog", {
				name: "Player card: Kilnara",
			});
			await expect(
				card.getByRole("list", { name: "Champion pool" }),
			).toBeVisible();
			const box = await card.boundingBox();
			const area = await appWindow.getByRole("main").boundingBox();
			if (!box || !area) throw new Error("no layout");
			// At least ~75 % of the usable content area, inside the window.
			expect(box.width).toBeGreaterThanOrEqual(area.width * 0.75);
			expect(box.height).toBeGreaterThanOrEqual(area.height * 0.75);
			expect(box.x).toBeGreaterThanOrEqual(0);
			expect(box.y).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width).toBeLessThanOrEqual(width);
			expect(box.y + box.height).toBeLessThanOrEqual(height);
			// #558: the whole card, pool included, fits without scrolling inside.
			expect(await measureCard(card)).toEqual(FITS);
			// The page itself never scrolls.
			expect(
				await appWindow.evaluate(() => {
					const page = document.scrollingElement ?? document.documentElement;
					return (
						page.scrollHeight <= page.clientHeight &&
						page.scrollWidth <= page.clientWidth
					);
				}),
			).toBe(true);
		});
	}

	test("#2002: the wedge under the mouse has its figure in the hub and its detail beside the wheel", async ({
		appWindow,
	}) => {
		await appWindow.setViewportSize({ width: 1280, height: 720 });
		await appWindow
			.getByRole("navigation", { name: "Main menu" })
			.getByRole("button", { name: "Database" })
			.click();
		await appWindow.getByRole("row", { name: /Kilnara/ }).click();
		const card = appWindow.getByRole("dialog", {
			name: "Player card: Kilnara",
		});
		await card
			.getByRole("radio", { name: "Attributes" })
			.check({ force: true });
		const wheel = card.locator("svg:has([data-wedge])");
		const box = await wheel.boundingBox();
		await expect(card.getByRole("region", { name: "Above" })).toBeVisible();
		await card.locator('[data-wedge="lanes"]').hover();
		await expect(card.locator('[data-wedge="lanes"]')).toHaveAttribute(
			"data-lit",
		);
		await expect(card.locator("[data-wedge][data-dim]")).toHaveCount(24);
		await expect(card.getByRole("region", { name: "Laning" })).toBeVisible();
		await expect(card.getByRole("region", { name: "Above" })).toBeHidden();
		// Nothing pops up over the wheel and it does not move.
		await expect(card.locator('[data-slot="tooltip-content"]')).toHaveCount(0);
		expect(await wheel.boundingBox()).toEqual(box);
		await card.getByRole("heading", { level: 2 }).hover();
		await expect(card.getByRole("region", { name: "Above" })).toBeVisible();
	});

	test("#858: the card compares with another player, on the bars and on the wheel", async ({
		appWindow,
	}) => {
		await appWindow.setViewportSize({ width: 1280, height: 720 });
		await appWindow
			.getByRole("navigation", { name: "Main menu" })
			.getByRole("button", { name: "Database" })
			.click();
		await appWindow.getByRole("row", { name: /Kilnara/ }).click();
		const card = appWindow.getByRole("dialog", {
			name: "Player card: Kilnara",
		});
		await card.getByRole("combobox", { name: "Compare with" }).click();
		// The list opens over the modal card, where it can be used.
		await expect(
			appWindow.getByRole("group", { name: "Similar level" }),
		).toBeVisible();
		await appWindow
			.getByRole("combobox", { name: "Search player" })
			.fill("Tide");
		await appWindow.getByRole("option", { name: /^Tidewren/ }).click();
		const bars = card.getByRole("list", { name: "Bars" });
		await expect(bars.getByRole("listitem")).toHaveCount(5);
		await expect(
			appWindow.getByRole("group", { name: "Similar level" }),
		).toBeHidden();
		// The tooltip shows over the modal card too, even when the pointer gets
		// there while the list still closes and gives focus back (#894).
		const tip = await hoverTooltip(bars.getByRole("listitem").first());
		await expect(tip).toContainText("Laning");
		expect(await measureCard(card)).toEqual(FITS);
		await card.getByRole("radio", { name: "Wheel" }).check({ force: true });
		await expect(
			card.getByRole("list", { name: "Profile by area: Kilnara and Tidewren" }),
		).toBeAttached();
		expect(await measureCard(card)).toEqual(FITS);
	});

	for (const { locale, menu, database, label, compare, search, views } of [
		{
			locale: "en-US",
			menu: "Main menu",
			database: "Database",
			label: "Player card",
			compare: "Compare with",
			search: "Search player",
			views: { attributes: "Attributes", bars: "Bars", wheel: "Wheel" },
		},
		{
			locale: "es-ES",
			menu: "Menú principal",
			database: "Base de datos",
			label: "Ficha de jugador",
			compare: "Comparar con",
			search: "Buscar jugador",
			views: { attributes: "Atributos", bars: "Barras", wheel: "Rueda" },
		},
	])
		test.describe(`player card in ${locale}`, () => {
			test.use({ systemLocale: locale });
			for (const [width, height] of [
				[1280, 720],
				[1366, 768],
				[1920, 1080],
			] as const) {
				test(`#1039, #2002: every view of the card and every detail of its wheel fit at ${width}x${height}`, async ({
					appWindow,
				}) => {
					await appWindow.setViewportSize({ width, height });
					await appWindow
						.getByRole("navigation", { name: menu })
						.getByRole("button", { name: database })
						.click();
					await appWindow.getByRole("row", { name: /Kilnara/ }).click();
					const card = appWindow.getByRole("dialog", {
						name: `${label}: Kilnara`,
					});
					await expect(card.locator("[data-wedge]")).toHaveCount(25);
					await appWindow.evaluate(() => document.fonts.ready);
					const fits = async (view: string) =>
						expect.soft(await misfits(card), view).toEqual([]);
					await fits("profile");
					await card
						.getByRole("radio", { name: views.attributes })
						.check({ force: true });
					await expect(card.locator("[data-name]")).toHaveCount(25);
					await fits("attributes");
					await card.getByRole("combobox", { name: compare }).click();
					await appWindow
						.getByRole("combobox", { name: search })
						.fill("Brinejack");
					await appWindow.getByRole("option", { name: /^Brinejack/ }).click();
					await expect(appWindow.getByRole("option")).toHaveCount(0);
					await expect(
						card.getByRole("list", { name: views.bars }),
					).toBeVisible();
					expect.soft(await measureCard(card), "bars").toEqual(FITS);
					await card
						.getByRole("radio", { name: views.wheel })
						.check({ force: true });
					await expect(card.locator("[data-name]")).toHaveCount(6);
					await fits("wheel of both");
				});
			}
		});

	test("the card's flag sits on the baseline of the big name", async ({
		appWindow,
	}) => {
		await appWindow
			.getByRole("navigation", { name: "Main menu" })
			.getByRole("button", { name: "Database" })
			.click();
		await appWindow.getByRole("row", { name: /Kilnara/ }).click();
		const heading = appWindow
			.getByRole("dialog", { name: "Player card: Kilnara" })
			.getByRole("heading", { level: 2, name: "Kilnara" });
		const offset = await flagBaselineOffset(heading);
		expect(Math.abs(offset)).toBeLessThanOrEqual(1.5);
	});

	test("#1018: the team filter shows each team's crest", async ({
		appWindow,
	}) => {
		await appWindow
			.getByRole("navigation", { name: "Main menu" })
			.getByRole("button", { name: "Database" })
			.click();
		const panel = appWindow.getByRole("complementary", { name: "Filters" });
		await panel.getByRole("combobox", { name: "Team" }).click();
		const forge = appWindow.getByRole("option", { name: /^Forge/ });
		await expect(forge.locator("svg, img")).toHaveCount(1);
		await forge.click();
		await expect(appWindow.getByRole("status")).toHaveText(
			/^[1-9]\d* of 40 players$/,
		);
		await expect(panel.getByRole("combobox", { name: "Team" })).toHaveText(
			"Forge",
		);
	});

	test("#988: the compare list stays below a dialog above the player card", async ({
		appWindow,
	}) => {
		await appWindow.setViewportSize({ width: 1280, height: 720 });
		await appWindow
			.getByRole("navigation", { name: "Main menu" })
			.getByRole("button", { name: "Database" })
			.click();
		await appWindow.getByRole("row", { name: /Kilnara/ }).click();
		const card = appWindow.getByRole("dialog", {
			name: "Player card: Kilnara",
		});
		// The Teams view has inline cards on this branch. Mount an overlay in
		// the player card's top layer, using the Base UI dialog's z-index.
		await card.evaluate((playerCard) => {
			const team = document.createElement("section");
			team.setAttribute("role", "dialog");
			team.setAttribute("aria-label", "Team card");
			team.className = "fixed inset-0 z-50 bg-panel";
			team.hidden = true;
			playerCard.prepend(team);
		});
		await card.getByRole("combobox", { name: "Compare with" }).click();
		await card.getByRole("combobox", { name: "Search player" }).fill("Tide");
		const option = card.getByRole("option", { name: /^Tidewren/ });
		await option.click({ trial: true });

		const team = card.getByRole("dialog", {
			name: "Team card",
			includeHidden: true,
		});
		await team.evaluate((element) => element.removeAttribute("hidden"));
		await expect
			.poll(() =>
				option.evaluate((element) => {
					const { x, y, width, height } = element.getBoundingClientRect();
					return document
						.elementFromPoint(x + width / 2, y + height / 2)
						?.closest('[role="dialog"]')
						?.getAttribute("aria-label");
				}),
			)
			.toBe("Team card");

		await team.evaluate((element) => element.remove());
		await option.click();
		await expect(card.getByText("Tidewren", { exact: true })).toHaveCount(2);
	});
});

test.describe("with the real content", () => {
	test.use({
		appEnv: { RIFT_E2E_CONTENT: "real" },
		seedAssetCache: true,
	});

	for (const [width, height] of [
		[1280, 720],
		[1366, 768],
	] as const)
		test(`the card stays still while it compares at ${width}x${height}`, async ({
			appWindow,
		}) => {
			await appWindow.setViewportSize({ width, height });
			await appWindow
				.getByRole("button", { name: "Continue", exact: true })
				.click();
			await appWindow
				.getByRole("navigation", { name: "Main menu" })
				.getByRole("button", { name: "Database" })
				.click();
			await appWindow.getByRole("row", { name: /\bChovy\b/ }).click();
			const card = appWindow.getByRole("dialog", {
				name: "Player card: Chovy",
			});
			await expect(card).toBeVisible();
			await appWindow.evaluate(() => document.fonts.ready);
			// The popups of the card must never widen its scroll area: a scrollbar
			// that comes and goes moves all of it (#1934).
			const recorded = await recordScrollAreas(card);

			await card.getByRole("combobox", { name: "Compare with" }).click();
			await expect(
				appWindow.getByRole("group", { name: "Similar level" }),
			).toBeVisible();
			await appWindow
				.getByRole("combobox", { name: "Search player" })
				.fill("a");
			await appWindow.getByRole("option").nth(1).click();
			await expect(appWindow.getByRole("option")).toHaveCount(0);
			// The tooltip of a champion at the foot of the card opens near its edge.
			await hoverTooltip(
				card
					.getByRole("list", { name: "Champion pool" })
					.last()
					.getByRole("listitem")
					.last(),
			);
			await card.getByRole("radio", { name: "Wheel" }).check({ force: true });
			await card.locator("[data-wedge]").first().hover();
			await expect(card.locator("[data-wedge][data-lit]")).toHaveCount(1);

			expect(await recorded()).toEqual(["fits"]);
		});

	for (const spanish of [false, true])
		test.describe(spanish ? "Spanish staff" : "English staff", () => {
			test.use({ systemLocale: spanish ? "es-ES" : "en-US" });
			test("staff table and card fit the window", async ({ appWindow }) => {
				await appWindow
					.getByRole("button", {
						name: spanish ? "Continuar" : "Continue",
						exact: true,
					})
					.click();
				await appWindow
					.getByRole("navigation", {
						name: spanish ? "Menú principal" : "Main menu",
					})
					.getByRole("button", { name: spanish ? "Base de datos" : "Database" })
					.click();
				await appWindow
					.getByRole("radio", { name: "Staff" })
					.check({ force: true });
				for (const [width, height] of [
					[1280, 720],
					[1366, 768],
					[1920, 1080],
				] as const) {
					await appWindow.setViewportSize({ width, height });
					const row = appWindow.getByRole("row", { name: /\bRyu\b/ });
					await expect(row).toBeVisible();
					await appWindow.evaluate(() => document.fonts.ready);
					expect
						.soft(
							await row.evaluate(
								(el) => el.getBoundingClientRect().right <= window.innerWidth,
							),
						)
						.toBe(true);
					if (!spanish && process.env.RIFT_STAFF_SHOTS)
						await appWindow.screenshot({
							path: `${process.env.RIFT_STAFF_SHOTS}/table-${width}x${height}.png`,
						});
					await row.click();
					const card = appWindow.getByRole("dialog", {
						name: spanish ? "Ficha de staff: Ryu" : "Staff card: Ryu",
					});
					await expect(card.locator("[data-wedge]")).toHaveCount(25);
					if (!spanish && process.env.RIFT_STAFF_SHOTS)
						await appWindow.screenshot({
							path: `${process.env.RIFT_STAFF_SHOTS}/card-${width}x${height}.png`,
						});
					expect.soft(await misfits(card)).toEqual([]);
					await card
						.getByRole("radio", { name: spanish ? "Atributos" : "Attributes" })
						.check({ force: true });
					expect.soft(await misfits(card)).toEqual([]);
					await appWindow.keyboard.press("Escape");
					await expect(row).toBeFocused();
				}
			});
		});
	// #578: the table is virtualised, so the rows on screen change while it
	// scrolls. Column widths must not follow them.
	test("columns keep their width and position while the players scroll at 1280x720", async ({
		appWindow,
	}) => {
		await appWindow.setViewportSize({ width: 1280, height: 720 });
		// The seeded cache lacks the official sounds and the network is off (#555).
		await appWindow
			.getByRole("button", { name: "Continue", exact: true })
			.click({ timeout: 15_000 });
		await appWindow
			.getByRole("navigation", { name: "Main menu" })
			.getByRole("button", { name: "Database" })
			.click();
		const table = appWindow.getByRole("table", { name: "All players" });
		await expect(table.locator("tbody tr[data-row-id]").first()).toBeVisible();
		const region = appWindow.getByRole("region", { name: "All players" });

		// Every header and every cell of the last mounted row, as [x, width]. The
		// first mounted row is pinned (it is the tab stop), the last one moves.
		const layout = () =>
			table.evaluate((el) => {
				const boxes = (cells: Iterable<Element>) =>
					[...cells].map((cell) => {
						const { x, width } = cell.getBoundingClientRect();
						return [Math.round(x), Math.round(width)];
					});
				const row = [...el.querySelectorAll("tbody tr[data-row-id]")].at(-1);
				return {
					headers: boxes(el.querySelectorAll("thead th")),
					cells: boxes(row?.children ?? []),
				};
			});

		const top = await layout();
		const lastId = await table
			.locator("tbody tr[data-row-id]")
			.last()
			.getAttribute("data-row-id");
		await region.evaluate((el) => {
			el.scrollTop = el.scrollHeight;
		});
		await expect(
			table.locator("tbody tr[data-row-id]").last(),
		).not.toHaveAttribute("data-row-id", lastId ?? "");
		const bottom = await layout();

		expect(bottom.headers).toEqual(top.headers);
		expect(bottom.cells).toEqual(top.cells);
		expect(top.cells).toEqual(top.headers);
		// It still fits: the table never scrolls sideways.
		expect(
			await region.evaluate((el) => el.scrollWidth <= el.clientWidth),
		).toBe(true);
	});
	// Plan 42, E7 and E9: the card's stats and the leaders fit without any
	// scroll of the page, nor sideways, at the three window sizes.
	for (const [width, height] of [
		[1280, 720],
		[1366, 768],
		[1920, 1080],
	] as const) {
		test(`the card's stats and the leaders fit at ${width}x${height}`, async ({
			appWindow,
		}) => {
			await appWindow.setViewportSize({ width, height });
			await appWindow
				.getByRole("button", { name: "Continue", exact: true })
				.click({ timeout: 15_000 });
			await appWindow
				.getByRole("navigation", { name: "Main menu" })
				.getByRole("button", { name: "Database" })
				.click();
			// The table is virtualised: filter so the row is mounted.
			await appWindow.getByPlaceholder("Player or team").fill("Faker");
			await appWindow.getByRole("row", { name: /Faker/ }).click();
			const card = appWindow.getByRole("dialog", {
				name: "Player card: Faker",
			});
			await card
				.getByRole("radiogroup", { name: "Card view" })
				.getByText("Stats")
				.click();
			await expect(
				card.getByRole("list", { name: "Percentiles: Faker" }),
			).toBeAttached();
			await expect(card).toBeInViewport({ ratio: 1 });
			expect.soft(await misfits(card)).toEqual([]);
			await appWindow.keyboard.press("Escape");

			await appWindow
				.getByRole("radiogroup", { name: "Section" })
				.getByText("Leaders")
				.click();
			const table = appWindow.getByRole("table", { name: "Stat leaders" });
			await expect(
				table.locator("tbody tr[data-row-id]").first(),
			).toBeVisible();
			const region = appWindow.getByRole("region", { name: "Stat leaders" });
			expect(
				await region.evaluate((el) => el.scrollWidth <= el.clientWidth),
			).toBe(true);
			// Narrow enough to fit beside the career's sidebar at 1280 px too.
			expect(
				await table.evaluate((el) => {
					const rem = Number.parseFloat(
						getComputedStyle(document.documentElement).fontSize,
					);
					return [...el.querySelectorAll("col")].reduce(
						(sum, col) => sum + Number.parseFloat(col.style.width) * rem,
						0,
					);
				}),
			).toBeLessThanOrEqual(1000);
		});

		test(`the comparer and the team leaders fit at ${width}x${height}`, async ({
			appWindow,
		}) => {
			await appWindow.setViewportSize({ width, height });
			await appWindow
				.getByRole("button", { name: "Continue", exact: true })
				.click({ timeout: 15_000 });
			await appWindow
				.getByRole("navigation", { name: "Main menu" })
				.getByRole("button", { name: "Database" })
				.click();
			for (const visit of [compareFour, teamLeaders]) {
				const result = await visit(appWindow);
				expect(
					await result.evaluate((el) => {
						const parent = el.parentElement;
						const page = document.scrollingElement ?? document.documentElement;
						return (
							parent &&
							parent.scrollWidth <= parent.clientWidth &&
							el.scrollWidth <= el.clientWidth &&
							page.scrollHeight <= page.clientHeight &&
							page.scrollWidth <= page.clientWidth
						);
					}),
				).toBe(true);
			}
			expect(
				await appWindow.evaluate(() => {
					const page = document.scrollingElement ?? document.documentElement;
					return (
						page.scrollHeight <= page.clientHeight &&
						page.scrollWidth <= page.clientWidth
					);
				}),
			).toBe(true);
		});
	}

	// The Spanish names and formulas are longer.
	test.describe("in Spanish", () => {
		test.use({ systemLocale: "es-ES" });

		test("the card's stats fit at 1280x720", async ({ appWindow }) => {
			await appWindow.setViewportSize({ width: 1280, height: 720 });
			await appWindow
				.getByRole("button", { name: "Continuar", exact: true })
				.click({ timeout: 15_000 });
			await appWindow
				.getByRole("navigation", { name: "Menú principal" })
				.getByRole("button", { name: "Base de datos" })
				.click();
			await appWindow.getByPlaceholder("Jugador o equipo").fill("Faker");
			await appWindow.getByRole("row", { name: /Faker/ }).click();
			const card = appWindow.getByRole("dialog", {
				name: "Ficha de jugador: Faker",
			});
			await card
				.getByRole("radiogroup", { name: "Vista de la ficha" })
				.getByText("Estadísticas")
				.click();
			await expect(
				card.getByRole("list", { name: "Percentiles: Faker" }),
			).toBeAttached();
			expect.soft(await misfits(card)).toEqual([]);
		});
	});
});
