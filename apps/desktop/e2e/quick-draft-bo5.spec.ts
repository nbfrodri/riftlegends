import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { playQuickDraftBo5 } from "./quick-draft-flow";

/**
 * #1273: «[logo][roles] 2 contra 3 [roles][logo]» stays on one line in the
 * event log at 1280×720 and 1366×768, without overflowing its row; the
 * outnumbered tag goes on a line of its own.
 */
async function expectMatchupsOnOneLine(page: Page) {
	for (const size of [
		{ width: 1280, height: 720 },
		{ width: 1366, height: 768 },
	]) {
		await page.setViewportSize(size);
		const rows = page.locator(":has(> [data-contest-team])");
		await expect(rows.first()).toBeVisible();
		const found = await rows.evaluateAll((items) =>
			items.map((row) => {
				const box = row.getBoundingClientRect();
				const parts = [...row.children].map((child) =>
					child.getBoundingClientRect(),
				);
				const top = Math.min(...parts.map((part) => part.top));
				const bottom = Math.max(...parts.map((part) => part.bottom));
				const tallest = Math.max(...parts.map((part) => part.height));
				const list = row.closest("li")?.getBoundingClientRect();
				return {
					lines: bottom - top <= tallest + 1 ? 1 : 2,
					inside:
						!list || box.right <= list.right + 1
							? true
							: box.right - list.right,
					overflow: row.scrollWidth - row.clientWidth,
				};
			}),
		);
		expect(found.length).toBeGreaterThan(0);
		for (const row of found)
			expect(row, `matchup at ${size.width}px`).toEqual({
				lines: 1,
				inside: true,
				overflow: 0,
			});
		await page.screenshot({
			path: test.info().outputPath(`matchup-${size.width}.png`),
		});
	}
}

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
		if (screen === "match") await expectMatchupsOnOneLine(appWindow);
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
