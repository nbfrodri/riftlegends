import type { ElectronApplication, Page } from "@playwright/test";
import type { MatchView } from "@rift-legends/contracts";
import type { CoreBridge } from "../src/main/core-bridge";
import { expect, test } from "./fixtures";
import { playQuickDraftBo5 } from "./quick-draft-flow";

declare const riftCore: CoreBridge;

/**
 * #1273: «[logo][roles] 2 contra 3 [roles][logo]» stays on one line in the
 * event log at 1280×720 and 1366×768, without overflowing its row.
 */
async function expectMatchupsOnOneLine(page: Page) {
	for (const size of [
		{ width: 1280, height: 720 },
		{ width: 1366, height: 768 },
	]) {
		await page.setViewportSize(size);
		const rows = page.locator(":has(> [data-contest-team])");
		await expect(rows.first()).toBeVisible();
		await expect(
			page.getByText("En inferioridad", { exact: true }),
		).toHaveCount(0);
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
 * Each kill of the log (#1272) reads «29:03 [role][champion] Killer [kill]
 * [role][champion] Victim» on one line at 1280×720 and 1366×768, inside its
 * event; what the kill meant (multikill, shutdown) may follow below. At 1280
 * the role icons give way so names of up to 10 letters fit uncut; from 1366 up
 * the role icons are back.
 */
async function expectKillsOnOneLine(page: Page) {
	for (const size of [
		{ width: 1280, height: 720 },
		{ width: 1366, height: 768 },
	]) {
		await page.setViewportSize(size);
		const lines = page.locator("[data-kill] > p:first-child");
		await expect(lines.first()).toBeVisible();
		const found = await lines.evaluateAll((items) =>
			items.map((line) => {
				// Who killed whom; the notes of the kill may wrap below it.
				const parts = [
					...line.querySelectorAll("[data-kill-core] > :not(.sr-only)"),
				].map((child) => child.getBoundingClientRect());
				const top = Math.min(...parts.map((part) => part.top));
				const bottom = Math.max(...parts.map((part) => part.bottom));
				const tallest = Math.max(...parts.map((part) => part.height));
				const right = Math.max(
					...[...line.children].map(
						(part) => part.getBoundingClientRect().right,
					),
				);
				const row = line.closest("li")?.getBoundingClientRect();
				const cut = [...line.querySelectorAll("b[data-side]")]
					.filter(
						(name) =>
							(name.textContent ?? "").length <= 10 &&
							name.scrollWidth > name.clientWidth,
					)
					.map((name) => name.textContent);
				const roles = [...line.querySelectorAll("[data-role-icon]")].filter(
					(icon) => icon.getBoundingClientRect().width > 0,
				).length;
				return {
					lines: bottom - top <= tallest + 1 ? 1 : 2,
					inside: !row || right <= row.right + 1 ? true : right - row.right,
					cut,
					roles: roles > 0,
				};
			}),
		);
		expect(found.length).toBeGreaterThan(0);
		for (const line of found)
			expect(line, `kill line at ${size.width}px`).toEqual({
				lines: 1,
				inside: true,
				cut: [],
				roles: size.width >= 1366,
			});
		await page.screenshot({
			path: test.info().outputPath(`kills-${size.width}.png`),
		});
	}
}

/**
 * Every map ends with the baron active for blue and nothing for red, whatever
 * the simulation gave. Only what the screen reads changes.
 */
async function endWithBlueBaron(app: ElectronApplication) {
	await app.evaluate(() => {
		const { query } = riftCore;
		const none = { herald: null, baron: null, elder: null };
		riftCore.query = async (body) => {
			const result = await query(body);
			if (
				!result.ok ||
				!("view" in result) ||
				JSON.parse(body).kind !== "match.view"
			)
				return result;
			const match = result.view as MatchView;
			const snapshots = match.snapshots.map((map, i, all) =>
				i < all.length - 1
					? map
					: {
							...map,
							blue: { ...map.blue, buffs: { ...none, baron: i + 3 } },
							red: { ...map.red, buffs: none, soul: false },
						},
			);
			return { ...result, view: { ...match, snapshots } };
		};
	});
}

/**
 * #1275: with an active buff listed on one side, each objective row of the
 * two team panels stays level with its pair on the other side (±1 px).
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
	await endWithBlueBaron(electronApp);
	await playQuickDraftBo5(electronApp, appWindow, async (screen) => {
		const flags = appWindow.getByRole("img", { name: "Reino Unido" });
		if (screen === "draft") {
			// No player is selected until a click (04-12): open the first one's
			// card. Forge's players are British; its side is the AI's choice.
			await appWindow
				.getByRole("region", { name: /^Lado (azul|rojo) Forge$/ })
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
		if (screen === "match") {
			await expectMatchupsOnOneLine(appWindow);
			await expectKillsOnOneLine(appWindow);
			await expectObjectivesAligned(appWindow);
		}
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
