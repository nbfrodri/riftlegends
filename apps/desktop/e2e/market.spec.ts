import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// The market with the real players of the content (#719).
test.use({ appEnv: { RIFT_E2E_CONTENT: "real" }, seedAssetCache: true });

const openMarket = async (page: Page) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	// The seeded cache lacks the official sounds and the network is off (#555).
	await page
		.getByRole("button", { name: "Continue", exact: true })
		.click({ timeout: 15_000 });
	await page.getByRole("button", { name: "Sandbox", exact: true }).click();
	await page.getByRole("button", { name: "Market", exact: true }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Market");
};

const table = (page: Page) =>
	page.getByRole("table", { name: "Available players" });
// Only the rows near the viewport are mounted; spacer rows are aria-hidden.
const dataRows = (page: Page) => table(page).locator("tbody tr[data-row-id]");

test("Market lists the real players at 1280x720 without page scroll", async ({
	appWindow,
}) => {
	await openMarket(appWindow);
	const status = appWindow.getByRole("status");
	await expect(status).toHaveText(/^(\d+) of \1 players$/);
	await expect(table(appWindow).getByRole("columnheader")).toHaveText([
		"Player",
		"Nationality",
		"Age",
		"Role",
		"Team",
		"League",
		"Rating",
	]);
	await expect(
		dataRows(appWindow).filter({ hasText: "Faker" }).first(),
	).toBeAttached();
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
	expect(
		await appWindow
			.getByRole("region", { name: "Available players" })
			.evaluate((el) => el.scrollWidth <= el.clientWidth),
	).toBe(true);

	// The header stays in view while the rows scroll.
	const region = appWindow.getByRole("region", { name: "Available players" });
	await region.evaluate((el) => el.scrollTo(0, el.scrollHeight));
	const [regionBox, headerBox] = await Promise.all([
		region.boundingBox(),
		table(appWindow)
			.getByRole("columnheader", { name: "Player" })
			.boundingBox(),
	]);
	expect(headerBox?.y).toBeGreaterThanOrEqual(regionBox?.y ?? Number.NaN);
	expect(headerBox?.y).toBeLessThan((regionBox?.y ?? 0) + 40);
});

test("Market combines panel filters, a preset and a cell filter, sorts and opens the card", async ({
	appWindow,
}) => {
	await openMarket(appWindow);
	const panel = appWindow.getByRole("complementary", { name: "Filters" });
	const status = appWindow.getByRole("status");
	const all = (await status.textContent()) ?? "";
	await panel
		.getByRole("group", { name: "Role" })
		.getByRole("button", { name: "Mid" })
		.click();
	await dataRows(appWindow)
		.filter({ hasText: "Faker" })
		.getByRole("button", { name: "T1" })
		.click();
	await expect(status).toHaveText(/^[1-9]\d* of \d+ players$/);
	const chips = appWindow.getByRole("list", { name: "Active filters" });
	await expect(chips.getByRole("listitem")).toHaveText([
		"Role: Mid",
		"Team: T1",
	]);
	await chips.getByRole("button", { name: "Remove filter Team: T1" }).click();
	// #1018: the league filter, with each league's logo.
	await panel.getByRole("combobox", { name: "League" }).click();
	const lck = appWindow.getByRole("option", { name: /^LCK/ });
	await expect(lck.getByRole("img", { includeHidden: true })).toBeAttached();
	await lck.click();
	await expect(chips.getByRole("listitem")).toHaveText([
		"Role: Mid",
		"League: LCK",
	]);
	await expect(dataRows(appWindow).filter({ hasText: "Faker" })).toHaveCount(1);
	// And the team filter, with each team's logo or crest.
	await panel.getByRole("combobox", { name: "Team" }).click();
	await expect(
		appWindow.getByRole("option", { name: /^T1/ }).locator("svg, img"),
	).toHaveCount(1);
	await appWindow.keyboard.press("Escape");
	await panel.getByRole("button", { name: "Young" }).click();
	await expect(
		panel.getByRole("slider", { name: "Maximum age" }),
	).toHaveAttribute("aria-valuenow", "21");
	await panel.getByRole("button", { name: "Clear filters" }).click();
	await expect(status).toHaveText(all);

	const rating = table(appWindow).getByRole("columnheader", { name: "Rating" });
	await rating.getByRole("button").click();
	await rating.getByRole("button").click();
	await expect(rating).toHaveAttribute("aria-sort", "descending");
	const levels = await dataRows(appWindow)
		.locator("td:last-child")
		.evaluateAll((cells) =>
			cells.slice(0, 5).map((cell) => Number.parseInt(cell.textContent ?? "")),
		);
	expect(levels).toEqual([...levels].sort((a, b) => b - a));

	const row = dataRows(appWindow).first();
	await row.focus();
	await appWindow.keyboard.press("ArrowDown");
	await expect(dataRows(appWindow).nth(1)).toBeFocused();
	await appWindow.keyboard.press("Enter");
	const card = appWindow.getByRole("dialog", { name: /^Player card: / });
	await expect(card.getByRole("list", { name: "Champion pool" })).toBeVisible();
	await expect(card).toBeInViewport({ ratio: 1 });
	await appWindow.keyboard.press("Escape");
	await expect(card).toBeHidden();
	await expect(dataRows(appWindow).nth(1)).toBeFocused();
});
