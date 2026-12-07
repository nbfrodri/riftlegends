import { expect, test } from "./fixtures";
import { playQuickDraftBo5 } from "./quick-draft-flow";

test.use({ systemLocale: "es-ES", appEnv: { RIFT_E2E_CORE: "1" } });

test("E1: plays a Bo5 against the AI from setup to the series result", async ({
	electronApp,
	appWindow,
}) => {
	// A whole Bo5 with the AI pauses takes over a minute; leave room for slow CI.
	test.setTimeout(240_000);
	await playQuickDraftBo5(electronApp, appWindow, async (screen) => {
		const flags = appWindow.getByRole("img", { name: "Reino Unido" });
		if (screen === "draft") {
			// No player is selected until a click (04-12): open the first one's card.
			await appWindow
				.getByRole("region", { name: /^Lado azul/ })
				.getByRole("button", { pressed: false })
				.first()
				.click();
			await expect(flags.first()).toBeVisible();
			// The open card drops over the board (#430): close it to reach the pool.
			await appWindow.keyboard.press("Escape");
			await expect(
				appWindow
					.getByRole("group", { name: /^Ficha de jugador/ })
					.locator('[data-slot="panel-body"]'),
			).toBeHidden();
		}
		if (screen === "roles") await expect(flags.first()).toBeVisible();
		if (screen === "game-result")
			// #1079: the result names each player, with no flag; nationality is
			// still checked in the draft and roles screens above.
			await expect(
				appWindow
					.getByRole("list", { name: "Daño a campeones" })
					.getByRole("listitem"),
			).toHaveCount(10);
	});
});
