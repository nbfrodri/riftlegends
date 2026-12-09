import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { playQuickDraftBo5 } from "./quick-draft-flow";

/**
 * #1275: with an active buff listed on one side (the seeded first map ends
 * with one), each objective row of the two team panels stays level with its
 * pair on the other side (±1 px).
 */
async function expectObjectivesAligned(page: Page) {
	await expect(
		page.getByRole("list", { name: "Efectos activos" }).first(),
	).toBeVisible();
	const [blue = [], red = []] = await page.evaluate(() =>
		[
			...document.querySelectorAll(
				'section[aria-label^="Estructuras y objetivos de"]',
			),
		].map((panel) =>
			[...panel.querySelectorAll("dl > div")].map((row) => {
				const box = row.getBoundingClientRect();
				return box.top + box.height / 2;
			}),
		),
	);
	expect(blue).toHaveLength(5);
	expect(red).toHaveLength(5);
	for (const [index, centre] of blue.entries())
		expect(Math.abs(centre - (red[index] ?? Number.NaN))).toBeLessThanOrEqual(
			1,
		);
}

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
		if (screen === "match") await expectObjectivesAligned(appWindow);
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
