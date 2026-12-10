import { expect, test } from "./fixtures";
import { seedNextSeries } from "./quick-draft-flow";

test.use({
	systemLocale: "es-ES",
	appEnv: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
	seedAssetCache: true,
});

// #1277: real pools are the longest (up to 2 mains and 5 secondary champions).
// They wrap inside their block, in two lines at most, and nothing is cut.
test("the Pools tab fits the real teams' pools", async ({
	appWindow,
	electronApp,
}) => {
	test.setTimeout(120_000);
	await appWindow
		.getByRole("button", { name: "Continuar", exact: true })
		.click({ timeout: 15_000 });
	await seedNextSeries(electronApp, 198);
	const button = (name: string) =>
		appWindow.getByRole("button", { name, exact: true });
	await button("Draft rápido").click();
	await button("Empezar serie").click();
	await appWindow.getByRole("radiogroup").getByRole("radio").last().check({
		force: true,
	});
	await button("Confirmar decisión").click();
	await button("Ir al draft").click();
	await appWindow.getByRole("tab", { name: "Pools" }).click();
	const panel = appWindow.getByRole("tabpanel", { name: "Pools" });
	await expect(panel.getByRole("table").first()).toBeVisible();
	for (const size of [
		{ width: 1280, height: 720 },
		{ width: 1366, height: 768 },
	]) {
		await appWindow.setViewportSize(size);
		const m = await panel.evaluate((el) => {
			const scroller = el.firstElementChild as HTMLElement;
			const box = scroller.getBoundingClientRect();
			const tiles = [...el.querySelectorAll("tbody button")].map((b) =>
				b.getBoundingClientRect(),
			);
			const tile = Math.min(...tiles.map((r) => r.height));
			const lines = [...el.querySelectorAll("tbody td")].map((td) => {
				const kids = [...td.querySelectorAll("button")];
				return new Set(
					kids.map((k) => Math.round(k.getBoundingClientRect().top)),
				).size;
			});
			const names = [...el.querySelectorAll("tbody th span.truncate")];
			const rows = [...el.querySelectorAll("tbody tr")];
			return {
				rows: rows.length,
				players: el.querySelectorAll('tbody th[scope="row"]').length,
				scroll: scroller.scrollHeight - scroller.clientHeight,
				lastBottom: Math.max(
					...rows.map((r) => r.getBoundingClientRect().bottom),
				),
				bottom: box.bottom,
				horizontal: scroller.scrollWidth - scroller.clientWidth,
				outside: tiles.filter((r) => r.right > box.right + 1).length,
				maxLines: Math.max(...lines),
				maxTiles: Math.max(
					...[...el.querySelectorAll("tbody td")].map(
						(td) => td.querySelectorAll("button").length,
					),
				),
				clipped: names.filter((n) => n.scrollWidth > n.clientWidth).length,
				tile,
			};
		});
		const where = `${size.width}x${size.height}: ${JSON.stringify(m)}`;
		expect(m.maxTiles, where).toBe(5);
		expect(m.horizontal, where).toBeLessThanOrEqual(0);
		expect(m.outside, where).toBe(0);
		expect(m.clipped, where).toBe(0);
		expect(m.maxLines, where).toBeLessThanOrEqual(2);
		// One row per player, and all 10 are visible without scrolling.
		expect(m.rows, where).toBe(10);
		expect(m.players, where).toBe(10);
		expect(m.scroll, where).toBeLessThanOrEqual(0);
		expect(m.lastBottom, where).toBeLessThanOrEqual(m.bottom + 1);
		expect(m.tile, where).toBeGreaterThanOrEqual(size.width === 1280 ? 32 : 40);
	}
});
