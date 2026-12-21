import type { Page } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
import { expect, test } from "./fixtures";

// Plan 14, #813, with the real core: the career opens in its own layout, with
// its sidebar (M3, M4); «Menú principal» ends its session, so «Continuar»
// reopens it and «Cargar» can delete it (M5).

test.use({ appEnv: { RIFT_E2E_CORE: "1" } });

const careerTile = (page: Page) =>
	page
		.getByRole("navigation", { name: "Main menu" })
		.getByRole("region", { name: "Career" });

test("the career's sidebar, Main menu and Continue, then deleting the closed career", async ({
	appWindow,
	electronApp,
}) => {
	await careerTile(appWindow).getByRole("button", { name: "New" }).click();
	await appWindow.getByRole("button", { name: "Next" }).click();
	await appWindow.getByRole("textbox", { name: "Name" }).fill("Layout");
	await enterCareer(electronApp, () =>
		appWindow.getByRole("button", { name: "Start" }).click(),
	);

	const sidebar = appWindow.getByRole("complementary", { name: "Sidebar" });
	await expect(sidebar.locator("time")).toBeVisible();
	const date = await sidebar.locator("time").getAttribute("datetime");
	await expect(sidebar.getByRole("button", { name: "Home" })).toHaveAttribute(
		"aria-current",
		"page",
	);
	await expect(
		appWindow.getByRole("heading", { level: 1, name: "Home" }),
	).toBeFocused();
	await sidebar.getByRole("button", { name: "Roster" }).press("Enter");
	await expect(appWindow.getByRole("table", { name: "Roster" })).toBeVisible();
	await sidebar.getByRole("button", { name: "Competition" }).click();
	await expect(
		appWindow.getByRole("heading", { name: "Competition", level: 1 }),
	).toBeVisible();

	await sidebar.getByRole("button", { name: "Collapse" }).click();
	await expect(sidebar.getByRole("button", { name: "Expand" })).toBeVisible();
	await expect(sidebar.locator("time")).toHaveCount(0);
	await sidebar.getByRole("button", { name: "Expand" }).click();

	await sidebar.getByRole("button", { name: "Main menu" }).click();
	await enterCareer(electronApp, () =>
		careerTile(appWindow).getByRole("button", { name: "Continue" }).click(),
	);
	await expect(sidebar.locator("time")).toHaveAttribute("datetime", date ?? "");

	await sidebar.getByRole("button", { name: "Main menu" }).click();
	await careerTile(appWindow).getByRole("button", { name: "Load" }).click();
	const row = appWindow.getByRole("listitem", { name: "Layout" });
	await row.getByRole("button", { name: "Delete" }).click();
	await appWindow
		.getByRole("alertdialog")
		.getByRole("button", { name: "Delete" })
		.click();
	await expect(appWindow.getByText("No saved careers.")).toBeVisible();
});
