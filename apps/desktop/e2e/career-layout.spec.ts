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
	await appWindow.setViewportSize({ width: 1280, height: 720 });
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
	const club = sidebar.getByRole("button", { name: "My club" });
	const fits = () =>
		club.evaluate((button) => {
			const list = button.parentElement;
			return list && list.scrollHeight <= list.clientHeight;
		});
	expect(await fits()).toBe(true);
	await club.press("Enter");
	await expect(club).toHaveAttribute("aria-current", "page");
	await expect(appWindow.getByRole("radio", { name: "History" })).toBeVisible();
	await appWindow.getByRole("button", { name: "Back", exact: true }).click();
	await expect(sidebar.getByRole("button", { name: "Home" })).toHaveAttribute(
		"aria-current",
		"page",
	);
	await sidebar.getByRole("button", { name: "Roster" }).press("Enter");
	await expect(appWindow.getByRole("table", { name: "Roster" })).toBeVisible();
	await appWindow.getByRole("radio", { name: "Contracts" }).click();
	const contracts = appWindow.getByRole("table", { name: "Contracts" });
	const figures = contracts.locator("tbody tr td:nth-child(4) [role=img]");
	await expect(figures.first()).toBeVisible();
	const positions = await figures.evaluateAll((rows) =>
		rows.map((row) =>
			Array.from(row.children, (part) => part.getBoundingClientRect().x),
		),
	);
	expect(positions.length).toBeGreaterThan(1);
	for (const position of positions) {
		expect(position).toHaveLength(3);
		expect(position).toEqual(positions[0]);
	}
	expect(
		await contracts.evaluate((table) => {
			const wide: string[] = [];
			for (let el = table.parentElement; el; el = el.parentElement) {
				if (el.scrollWidth > el.clientWidth)
					wide.push(`${el.className}: ${el.scrollWidth} > ${el.clientWidth}`);
			}
			return wide;
		}),
	).toEqual([]);
	await sidebar.getByRole("button", { name: "Competition" }).click();
	await expect(
		appWindow.getByRole("heading", { name: "Competition", level: 1 }),
	).toBeVisible();

	await sidebar.getByRole("button", { name: "Collapse" }).click();
	await expect(sidebar.getByRole("button", { name: "Expand" })).toBeVisible();
	await expect(sidebar.locator("time")).toHaveCount(0);
	expect(await fits()).toBe(true);
	await sidebar.getByRole("button").first().click();
	await expect(club).toHaveAttribute("aria-current", "page");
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
