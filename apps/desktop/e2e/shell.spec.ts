import { expect, test } from "./fixtures";

test("the English menu fits the minimum window with every action in view", async ({
	appWindow,
}) => {
	await appWindow.setViewportSize({ width: 1280, height: 720 });
	await expect(appWindow.locator("html")).toHaveAttribute("lang", "en");
	const menu = appWindow.getByRole("navigation", { name: "Main menu" });
	// Six modes and tools, and New in the career tile while no career exists.
	await expect(menu.getByRole("button")).toHaveCount(7);
	for (const action of await menu.getByRole("button").all())
		await expect(action).toBeInViewport({ ratio: 1 });
	const main = appWindow.getByRole("main");
	expect(
		await main.evaluate(
			(el) =>
				el.scrollWidth === el.clientWidth &&
				el.scrollHeight === el.clientHeight,
		),
	).toBe(true);
	await expect(
		appWindow.getByRole("complementary", { name: "Sidebar" }),
	).toHaveCount(0);
});

test.describe("with a Spanish system", () => {
	test.use({ systemLocale: "es-ES" });
	test("labels the menu and the title bar in Spanish", async ({
		appWindow,
	}) => {
		await expect(appWindow.locator("html")).toHaveAttribute("lang", "es");
		await expect(
			appWindow
				.getByRole("navigation", { name: "Menú principal" })
				.getByRole("button", { name: "Draft rápido" }),
		).toBeVisible();
		await expect(
			appWindow.getByRole("banner").getByRole("button", { name: "Cerrar" }),
		).toBeVisible();
	});
});

test("Tab moves visible keyboard focus between modes and Enter opens one", async ({
	appWindow,
}) => {
	await appWindow.getByRole("button", { name: "Quick draft" }).focus();
	await appWindow.keyboard.press("Tab");
	const tournament = appWindow.getByRole("button", {
		name: "Tournament",
		exact: true,
	});
	await expect(tournament).toBeFocused();
	await expect(tournament).toHaveCSS("outline-style", "solid");
	expect(
		await tournament.evaluate((el) =>
			Number.parseFloat(getComputedStyle(el).outlineWidth),
		),
	).toBeGreaterThanOrEqual(2);
	await appWindow.keyboard.press("Enter");
	await expect(appWindow.getByRole("heading", { level: 1 })).toHaveText(
		"Tournament",
	);
});

test("T7: navigating through modes keeps the window location unchanged", async ({
	appWindow,
}) => {
	const menu = appWindow.getByRole("navigation", { name: "Main menu" });
	await expect(menu).toBeVisible();
	const initial = await appWindow.evaluate(() => location.href);
	expect(initial).toMatch(/^file:.*index\.html(\?[^#]*)?$/);
	const length = await appWindow.evaluate(() => history.length);
	for (const [name, title, back] of [
		["Database", "Database", "Main menu"],
		["Settings", "Settings", "Back"],
		["Quick draft", "Set up series", "Main menu"],
	] as const) {
		await menu.getByRole("button", { name }).click();
		await expect(appWindow.getByRole("heading", { level: 1 })).toHaveText(
			title,
		);
		expect(await appWindow.evaluate(() => location.href)).toBe(initial);
		await appWindow.getByRole("button", { name: back, exact: true }).click();
		await expect(menu).toBeVisible();
	}
	expect(await appWindow.evaluate(() => history.length)).toBe(length);
});
