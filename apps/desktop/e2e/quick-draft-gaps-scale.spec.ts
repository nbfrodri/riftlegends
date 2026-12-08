import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { playQuickDraftBo5 } from "./quick-draft-flow";

test.use({ systemLocale: "es-ES", appEnv: { RIFT_E2E_CORE: "1" } });

const sizes = [
	{ width: 1280, height: 720 },
	{ width: 1366, height: 768 },
	{ width: 1920, height: 1080 },
	{ width: 2560, height: 1440 },
];

/**
 * #1083: in the differences by role, the photos, the text and the bars grow
 * in the same proportion: their ratios to the text size do not change between
 * window sizes.
 */
async function ratios(page: Page) {
	return page
		.getByRole("table", { name: "Diferencias por rol" })
		.evaluate((table) => {
			const first = (selector: string) => {
				const el = table.querySelector(selector);
				if (!el) throw new Error(`no ${selector}`);
				return el.getBoundingClientRect();
			};
			const text = Number.parseFloat(getComputedStyle(table).fontSize);
			const photo = first("tr[data-role] td span.relative").height;
			// The grid columns of a lead line: amount, track, icon, track, amount.
			const lead =
				table.querySelector("[data-bar]")?.parentElement?.parentElement;
			const track = Number.parseFloat(
				getComputedStyle(lead as Element).gridTemplateColumns.split(" ")[1] ??
					"0",
			);
			return {
				photo: photo / text,
				track: track / text,
				bar: first("tr[data-role] [data-bar]").height / text,
			};
		});
}

test("#1083: photos, text and bars of the role differences scale together", async ({
	electronApp,
	appWindow,
}) => {
	test.setTimeout(240_000);
	await appWindow.setViewportSize({ width: 1366, height: 768 });
	const seen: Record<string, number[]> = { photo: [], track: [], bar: [] };
	let checked = 0;
	await playQuickDraftBo5(electronApp, appWindow, async (screen) => {
		if (screen !== "game-result" && screen !== "series-result") return;
		for (const size of sizes) {
			await appWindow.setViewportSize(size);
			await appWindow.evaluate(async () => {
				await document.fonts.ready;
			});
			const measured = await ratios(appWindow);
			for (const key of Object.keys(seen)) {
				const list = seen[key];
				const value = measured[key as keyof typeof measured];
				if (list) list.push(value);
			}
		}
		checked++;
	});
	expect(checked).toBe(2);
	for (const [key, list] of Object.entries(seen)) {
		const spread = Math.max(...list) / Math.min(...list);
		expect(
			spread,
			`${key} to text ratios across sizes: ${list.map((n) => n.toFixed(2)).join(", ")}`,
		).toBeLessThanOrEqual(1.08);
	}
});
