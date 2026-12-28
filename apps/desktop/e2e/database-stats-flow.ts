import type { Locator, Page } from "@playwright/test";
import { expect } from "./fixtures";

/** The radio itself is hidden: its label is what a player presses. */
const section = (within: Page | Locator, name: string, option: string) =>
	within
		.getByRole("radiogroup", { name })
		.getByText(option, { exact: true })
		.click();

export async function compareFour(page: Page) {
	await section(page, "Section", "Compare");
	for (const handle of ["Faker", "Chovy", "Caps", "ShowMaker"]) {
		await page.getByRole("combobox", { name: "Add player" }).click();
		await page.getByRole("combobox", { name: "Search player" }).fill(handle);
		await page
			.getByRole("option", { name: new RegExp(`^${handle}\\b`) })
			.click();
	}
	await expect(page.getByRole("row", { name: /^GD@15/ })).toBeVisible();
	await expect(
		page.getByRole("list", {
			name: "Percentiles: Faker, Chovy, Caps, and ShowMaker",
		}),
	).toBeAttached();
	return page.getByRole("table", { name: "Compare" });
}

export async function teamLeaders(page: Page) {
	await section(page, "Section", "Leaders");
	const leaders = page.getByRole("region", { name: "Leaders", exact: true });
	await section(leaders, "Stat leaders", "Teams");
	const table = page.getByRole("table", { name: "Team leaders" });
	await expect(table.locator("tbody tr[data-row-id]").first()).toBeVisible();
	return table;
}
