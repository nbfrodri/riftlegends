import type { Page } from "@playwright/test";
import { expect } from "./fixtures";

export async function compareFour(page: Page) {
	await page.getByRole("radio", { name: "Compare", exact: true }).click();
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
	await page.getByRole("radio", { name: "Leaders" }).click();
	const leaders = page.getByRole("region", { name: "Leaders", exact: true });
	await leaders.getByRole("radio", { name: "Teams" }).click();
	const table = page.getByRole("table", { name: "Team leaders" });
	await expect(table.locator("tbody tr[data-row-id]").first()).toBeVisible();
	return table;
}
