import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

test.use({ appEnv: { RIFT_E2E_CONTENT: "real" }, seedAssetCache: true });

// #1302: every series in Home's «Latest series» opens its detail, before and
// after reopening the career.

/** Opens each series listed on Home and checks its result is shown. */
async function openEveryLatestSeries(page: Page) {
	const home = page.getByRole("main");
	const rows = home
		.getByRole("region", { name: "Latest series" })
		.getByRole("button");
	await expect(rows.first()).toBeVisible();
	const count = await rows.count();
	expect(count).toBeGreaterThan(1);
	for (let index = 0; index < count; index++) {
		const label = (await rows.nth(index).getAttribute("aria-label")) ?? "";
		await rows.nth(index).click();
		await expect(
			page.getByRole("region", { name: "Series winner" }),
			`series ${index + 1}: ${label}`,
		).toBeVisible({ timeout: 30_000 });
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(/ vs /);
		await page.getByRole("button", { name: "Back" }).click();
		await expect(
			page.getByRole("heading", { name: "Home", level: 1 }),
		).toBeVisible();
	}
}

test("every series in Latest series opens, also after reopening the career", async ({
	appWindow: page,
}) => {
	test.setTimeout(300_000);
	// The seeded cache lacks the official sounds and the network is off (#555).
	await page
		.getByRole("button", { name: "Continue", exact: true })
		.click({ timeout: 15_000 });
	const menu = page.getByRole("navigation", { name: "Main menu" });
	const career = menu.getByRole("region", { name: "Career" });
	await career.getByRole("button", { name: "New" }).click();
	await page.getByRole("textbox", { name: "Name" }).fill("Latest");
	await page.getByRole("button", { name: "Start" }).click();
	await expect(
		page.getByRole("heading", { name: "Home", level: 1 }),
	).toBeVisible();
	const sidebar = page.getByRole("complementary", { name: "Sidebar" });
	const home = page.getByRole("main");

	await sidebar.getByRole("button", { name: "Settings" }).click();
	await page.getByRole("tab", { name: "Match" }).click();
	await page
		.getByRole("radiogroup", { name: "When your series comes up" })
		.getByText("Simulate", { exact: true })
		.click();
	await page.getByRole("button", { name: "Back" }).click();

	// A few weeks: Continue until four series of the user are played.
	const meeting = page.getByRole("dialog", { name: "Board meeting" });
	const rows = home
		.getByRole("region", { name: "Latest series" })
		.getByRole("button");
	await expect(async () => {
		if (await meeting.isVisible())
			await meeting.getByRole("button", { name: "Close" }).click();
		const button = sidebar.getByRole("button", { name: "Continue" });
		if ((await button.getAttribute("aria-disabled")) !== "true")
			await button.click();
		expect(await rows.count()).toBeGreaterThanOrEqual(4);
	}).toPass({ timeout: 120_000 });
	await expect(sidebar.getByRole("button", { name: "Stop" })).toHaveCount(0, {
		timeout: 60_000,
	});
	if (await meeting.isVisible())
		await meeting.getByRole("button", { name: "Close" }).click();

	await openEveryLatestSeries(page);

	await page.getByRole("button", { name: "Main menu" }).click();
	await career.getByRole("button", { name: "Continue" }).click();
	await expect(
		page.getByRole("heading", { name: "Home", level: 1 }),
	).toBeVisible();
	await openEveryLatestSeries(page);
});
