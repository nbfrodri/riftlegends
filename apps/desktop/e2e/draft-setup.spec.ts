import { expect, test } from "./fixtures";
import { recordCore, seedNextSeries } from "./quick-draft-flow";

test.use({ appEnv: { RIFT_E2E_CORE: "1" } });

// Plan 09, U1 and U2 in the real app: configure a series against the real core
// and reach the screen after the side choice.
test("configures a series and goes on to the draft after choosing a side", async ({
	appWindow,
	electronApp,
}) => {
	await appWindow
		.getByRole("button", { name: "Quick draft", exact: true })
		.click();
	await expect(
		appWindow.getByRole("heading", { level: 1, name: "Set up series" }),
	).toBeVisible();
	await expect(
		appWindow.getByRole("complementary", { name: "Rival staff" }),
	).toContainText("Iko Rhane");

	await appWindow.getByRole("radio", { name: "Bo1" }).check({ force: true });
	await seedNextSeries(electronApp, 7);
	await appWindow.getByRole("button", { name: "Start series" }).click();

	await expect(
		appWindow.getByRole("heading", { level: 1, name: "Side and order" }),
	).toBeVisible();
	await appWindow
		.getByRole("radio", { name: "Red side" })
		.check({ force: true });
	await appWindow.getByRole("button", { name: "Confirm choice" }).click();
	await appWindow.getByRole("button", { name: "Go to draft" }).click();

	await expect(
		appWindow.getByRole("heading", { level: 1, name: "Draft", exact: true }),
	).toBeVisible();
});

// Plan 37, U1 and U2 (#1658): the estimate ends in the background, and the
// core answers another request before its next sample.
test("tells the win chance of a series while the core stays free", async ({
	appWindow,
	electronApp,
}) => {
	test.setTimeout(120_000);
	const core = await recordCore(electronApp);
	await appWindow
		.getByRole("button", { name: "Quick draft", exact: true })
		.click();
	const odds = appWindow.locator("[data-odds]");
	await expect(odds.getByText("Calculating")).toBeVisible();
	const from = await core.mark();
	await appWindow.getByRole("radio", { name: "Bo5" }).check({ force: true });
	// Six reads of a Bo5 whose first range needs thirty samples.
	for (let read = 0, at = from; read < 6; read++, at = await core.mark())
		await core.served(at, ({ kind, ok }) => kind === "odds.view" && ok);
	await expect(odds.getByText("Calculating")).toBeVisible();
	await appWindow.getByRole("radio", { name: "Bo1" }).check({ force: true });
	await appWindow
		.locator('[data-odds][aria-busy="false"]')
		.waitFor({ state: "visible" });
	await expect(odds.locator("[aria-live]")).toHaveText(
		/^Series win chance, (Favorite|Even|Underdog)\.$/,
	);
	await expect(odds.getByText("Calculating")).toHaveCount(0);
});
