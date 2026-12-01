import { expect, test } from "./fixtures";
import { seedNextSeries } from "./quick-draft-flow";

test.use({ appEnv: { RIFT_E2E_CORE: "1" } });

test("keeps the AI panel preference when the draft screen is reopened", async ({
	appWindow,
	electronApp,
}) => {
	async function openDraft() {
		await appWindow
			.getByRole("button", { name: "Quick draft", exact: true })
			.click();
		await seedNextSeries(electronApp, 7);
		await appWindow.getByRole("button", { name: "Start series" }).click();
		await appWindow.getByRole("button", { name: "Confirm choice" }).click();
		await appWindow.getByRole("button", { name: "Go to draft" }).click();
	}

	await openDraft();
	const panel = appWindow.getByRole("group", { name: "AI decisions" });
	const empty = panel.getByText("The rival has not made a decision yet.");
	await expect(panel).not.toHaveAttribute("open", "");
	await panel.getByText("AI decisions").click();
	await expect(empty).toBeVisible();

	await appWindow
		.getByRole("button", { name: "Main menu", exact: true })
		.click();
	await openDraft();
	await expect(empty).toBeVisible();
});
