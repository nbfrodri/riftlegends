import { enterCareer } from "./career-entry-flow";
import { expect, test } from "./fixtures";

// #640: a click on a roster row of the team page opens the player card, and
// Escape closes it and gives the focus back to the row.

test("the roster opens the player card and Escape gives the focus back", async ({
	appWindow,
}) => {
	await appWindow.setViewportSize({ width: 1280, height: 720 });
	await appWindow
		.getByRole("navigation", { name: "Main menu" })
		.getByRole("button", { name: "Sandbox" })
		.click();
	await appWindow
		.getByRole("list", { name: "Competitions" })
		.getByRole("button", { name: /Rift League/ })
		.click();
	await appWindow
		.getByRole("table", { name: "Standings: Regular" })
		.locator('tr[data-row-id="forge"]')
		.click();
	await expect(
		appWindow.getByRole("heading", { level: 1, name: "Forge" }),
	).toBeVisible();
	const row = appWindow
		.getByRole("table", { name: "Roster" })
		.getByRole("row")
		.nth(1);
	await row.click();
	const card = appWindow.getByRole("dialog", { name: /^Player card: / });
	await expect(card).toBeVisible();
	await expect(
		card.getByRole("heading", { level: 2, name: "Emberjaw" }),
	).toBeVisible();
	if (process.env.RIFT_CARD_SHOT)
		await appWindow.screenshot({ path: process.env.RIFT_CARD_SHOT });
	await appWindow.keyboard.press("Escape");
	await expect(card).toBeHidden();
	await expect(row).toBeFocused();
});

// #1077, #1729: with games played, the roster shows the KDA ratio and the
// summary its key stats; the page still fits without scrolling.
for (const [width, height] of [
	[1280, 720],
	[1366, 768],
] as const) {
	test(`the team page with averages fits at ${width}x${height}`, async ({
		appWindow,
	}) => {
		await appWindow.setViewportSize({ width, height });
		await appWindow
			.getByRole("navigation", { name: "Main menu" })
			.getByRole("button", { name: "Sandbox" })
			.click();
		await appWindow
			.getByRole("group", { name: "Advance" })
			.getByRole("button", { name: "Play day" })
			.click();
		await expect(appWindow.getByText(/^Matchday 1 of \d+$/)).toBeVisible({
			timeout: 30_000,
		});
		await appWindow
			.getByRole("list", { name: "Competitions" })
			.getByRole("button", { name: /Rift League/ })
			.click();
		await appWindow
			.getByRole("table", { name: "Standings: Regular" })
			.locator('tr[data-row-id="forge"]')
			.click();
		await expect(
			appWindow.getByRole("heading", { level: 1, name: "Forge" }),
		).toBeVisible();
		const roster = appWindow.getByRole("table", { name: "Roster" });
		await expect(roster.getByRole("cell", { name: /^\d+\.\d$/ })).toHaveCount(
			5,
		);
		for (const label of ["Games won", "Kills per game", "KDA"])
			await expect(
				appWindow.getByText(label, { exact: true }).first(),
			).toBeVisible();
		// Nothing scrolls sideways: not the page, not the roster.
		expect(
			await appWindow
				.getByRole("main")
				.evaluate((el) => el.scrollWidth <= el.clientWidth),
		).toBe(true);
		expect(
			await roster.evaluate((el) => {
				const box = el.closest("[class*='overflow']") ?? el;
				return box.scrollWidth <= box.clientWidth;
			}),
		).toBe(true);
	});
}

// #1935: beside the series and the career's sidebar, the roster had room for
// one letter of each name.
test.describe("in a career with real players", () => {
	test.use({
		seedAssetCache: true,
		appEnv: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
	});

	test("every name of the roster reads whole at 1280x720", async ({
		appWindow: page,
		electronApp,
	}) => {
		await page.setViewportSize({ width: 1280, height: 720 });
		await page.getByRole("button", { name: "Continue", exact: true }).click();
		await page
			.getByRole("region", { name: "Career" })
			.getByRole("button", { name: "New" })
			.click();
		await page.getByRole("button", { name: "Next" }).click();
		await enterCareer(electronApp, () =>
			page.getByRole("button", { name: "Start" }).click(),
		);
		await expect(
			page.getByRole("heading", { level: 1, name: "Home" }),
		).toBeFocused();
		await expect(page.getByRole("button", { name: "Collapse" })).toBeVisible();
		await page.getByRole("button", { name: "Ranking", exact: true }).click();
		await page
			.getByRole("table", { name: "World ranking" })
			.locator('tr[data-row-id="Hanwha Life Esports"]')
			.click();
		const names = page
			.getByRole("table", { name: "Roster" })
			.locator("[data-cell-text]");
		await expect(names.first()).toBeVisible();
		expect(
			await names.evaluateAll((all) =>
				all
					.filter((name) => name.scrollWidth > name.clientWidth)
					.map((name) => name.textContent),
			),
		).toEqual([]);
	});
});
