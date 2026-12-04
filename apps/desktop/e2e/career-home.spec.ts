import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// Plan 14, #815, with the real core: the career's home fits 1280×720 and
// 1366×768 (I3); «Continuar» stops at the user's series, opens its pre-series
// (#816) and says why it waits (A1); with «Simular» it plays to the final
// stop, which sums up the objectives and leaves «Continuar» off (A3, A4).

/** No page scroll: nothing between Home's heading and the window scrolls. */
const fits = (page: Page) =>
	page.getByRole("heading", { name: "Home", level: 1 }).evaluate((heading) => {
		for (let el = heading.parentElement; el; el = el.parentElement)
			if (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)
				return false;
		return true;
	});

/** Clicks «Continue» and waits until the run is over. */
async function next(sidebar: ReturnType<Page["getByRole"]>) {
	await sidebar.getByRole("button", { name: "Continue" }).click();
	await expect(sidebar.getByRole("button", { name: "Stop" })).toHaveCount(0, {
		timeout: 60_000,
	});
}

test("Home fits, Continue stops at the user's series and, with Simulate, at the end of the season", async ({
	appWindow,
}) => {
	await appWindow
		.getByRole("navigation", { name: "Main menu" })
		.getByRole("region", { name: "Career" })
		.getByRole("button", { name: "New" })
		.click();
	await appWindow.getByRole("textbox", { name: "Name" }).fill("Home");
	await appWindow.getByRole("button", { name: "Start" }).click();
	await expect(
		appWindow.getByRole("heading", { name: "Home", level: 1 }),
	).toBeVisible();
	const sidebar = appWindow.getByRole("complementary", { name: "Sidebar" });
	const home = appWindow.getByRole("main");
	await expect(home.getByRole("region", { name: "Next series" })).toBeVisible();

	for (const size of [
		{ width: 1280, height: 720 },
		{ width: 1366, height: 768 },
	]) {
		await appWindow.setViewportSize(size);
		await expect(
			home.getByRole("region", { name: /^Standings/ }).getByRole("row"),
		).not.toHaveCount(0);
		expect(await fits(appWindow)).toBe(true);
	}

	// The season opens with the board's meeting (#817), before any day.
	await next(sidebar);
	const meeting = appWindow.getByRole("dialog", { name: "Board meeting" });
	await meeting.getByRole("button", { name: "Close" }).click();
	await next(sidebar);
	// Its pre-series opens (#816); closed, Continue says the series waits.
	await appWindow
		.getByRole("dialog")
		.getByRole("button", { name: "Close" })
		.click();
	const waiting = sidebar.getByRole("button", { name: "Continue" });
	await expect(waiting).not.toHaveAttribute("aria-disabled", "true");
	await expect(waiting).toHaveAccessibleDescription(
		/^Your series against .+ is waiting\.$/,
	);
	await expect(home.getByText("Today")).toBeVisible();

	await sidebar.getByRole("button", { name: "Settings" }).click();
	await appWindow.getByRole("tab", { name: "Match" }).click();
	await appWindow
		.getByRole("radiogroup", { name: "When your series comes up" })
		.getByText("Simulate", { exact: true })
		.click();
	await appWindow.getByRole("button", { name: "Back" }).click();

	// A board verdict may stop it before the end (A1): Continue until over,
	// closing its meeting.
	await expect(async () => {
		if (await meeting.isVisible())
			await meeting.getByRole("button", { name: "Close" }).click();
		const button = sidebar.getByRole("button", { name: "Continue" });
		if ((await button.getAttribute("aria-disabled")) !== "true")
			await button.click();
		await expect(home.getByText(/^Season \d+ over$/)).toBeVisible({
			timeout: 2_000,
		});
	}).toPass({ timeout: 60_000 });
	await expect(home.getByText(/^Season \d+ over$/)).toBeVisible();
	await expect(home.getByText(/^Objectives met: \d of \d\.$/)).toBeVisible();
	await expect(
		sidebar.getByRole("button", { name: "Continue" }),
	).toHaveAccessibleDescription("The season is over.");
	await expect(
		home.getByRole("region", { name: "Latest series" }).getByRole("button"),
	).toHaveCount(5);
	expect(await fits(appWindow)).toBe(true);
});
