import type { Locator, Page } from "@playwright/test";
import { mapPoint, PITS } from "../src/renderer/match/rift-layout";
import { expect, test } from "./fixtures";
import { playQuickDraftBo5 } from "./quick-draft-flow";
import { expectSideCentred } from "./side-centred";

test.use({ systemLocale: "es-ES", appEnv: { RIFT_E2E_CORE: "1" } });

// #876: like the draft board (#503), the quick draft screens use the whole
// window at every supported size: nothing scrolls and no large gap is left.
const sizes = [
	{ width: 1280, height: 720 },
	{ width: 1366, height: 768 },
	{ width: 1920, height: 1080 },
	{ width: 2560, height: 1440 },
];

type Box = { x: number; y: number; width: number; height: number };
const bottom = (box: Box) => box.y + box.height;

async function boxOf(page: Page, selector: string) {
	const box = await page.locator(selector).first().boundingBox();
	if (!box) throw new Error(`${selector} must show`);
	return box;
}

async function expectNoScroll(page: Page, size: string) {
	const scroll = await page.evaluate(() => {
		const main = document.querySelector("main") as HTMLElement;
		return {
			page: document.documentElement.scrollHeight - innerHeight,
			main: main.scrollHeight - main.clientHeight,
		};
	});
	expect(scroll, size).toEqual({ page: 0, main: 0 });
}

/** The minimap is as large as its cell allows and stays inside the map pane. */
async function expectMapToFill(page: Page, size: string) {
	const pane = await page
		.getByRole("region", { name: "Mapa", exact: true })
		.boundingBox();
	const rift = await boxOf(page, "[data-rift-map]");
	const cell = await page
		.locator("[data-rift-map]")
		.evaluate((node) => node.parentElement?.getBoundingClientRect().toJSON());
	if (!pane || !cell) throw new Error("The map must show");
	expect(rift.y, size).toBeGreaterThanOrEqual(pane.y - 1);
	expect(bottom(rift), size).toBeLessThanOrEqual(bottom(pane) + 1);
	expect(rift.width, size).toBeGreaterThanOrEqual(
		Math.min(cell.width, cell.height) - 2,
	);
	// The map fills the pane's height: no band of empty panel above or below.
	expect(rift.height, size).toBeGreaterThanOrEqual(cell.height - 40);
	for (const team of ["Forge", "Shoal"])
		await expect(
			page.getByRole("region", { name: `Estructuras y objetivos de ${team}` }),
			size,
		).toBeInViewport({ ratio: 1 });
	// Each pit's objective icon is centred on the pit's real position.
	for (const pit of ["baron", "dragon"] as const) {
		const icon = await boxOf(page, `[data-pit=${pit}] [data-pit-icon]`);
		const { left, top } = mapPoint(PITS[pit]);
		const off = {
			x: icon.x + icon.width / 2 - (rift.x + (rift.width * left) / 100),
			y: icon.y + icon.height / 2 - (rift.y + (rift.height * top) / 100),
		};
		expect(Math.abs(off.x), `${size} ${pit}`).toBeLessThanOrEqual(1);
		expect(Math.abs(off.y), `${size} ${pit}`).toBeLessThanOrEqual(1);
	}
}

/** The face to face table reaches the bottom of its panel; spells are big. */
async function expectFaceToFaceToFill(page: Page, size: string) {
	const table = page.getByRole("table", { name: "Cara a cara" });
	const gap = await table.evaluate((node) => {
		const section = node.closest("section") as HTMLElement;
		const padding = Number.parseFloat(getComputedStyle(section).paddingBottom);
		return (
			section.getBoundingClientRect().bottom -
			padding -
			node.getBoundingClientRect().bottom
		);
	});
	expect(gap, size).toBeLessThanOrEqual(2);
	const spells = await page
		.locator("[data-part=spells] [data-spell]")
		.evaluateAll((nodes) =>
			nodes.map((node) => node.getBoundingClientRect().width),
		);
	expect(spells.length, size).toBe(20);
	expect(Math.min(...spells), size).toBeGreaterThanOrEqual(24);
}

test("#876: the match fills the window at every size", async ({
	electronApp,
	appWindow,
}) => {
	test.setTimeout(240_000);
	await appWindow.setViewportSize({ width: 1366, height: 768 });
	let checked = 0;
	await playQuickDraftBo5(electronApp, appWindow, async (screen) => {
		if (screen !== "match") return;
		for (const viewport of sizes) {
			const size = `${viewport.width}x${viewport.height}`;
			await appWindow.setViewportSize(viewport);
			await expectNoScroll(appWindow, size);
			await expectMapToFill(appWindow, size);
		}
		await appWindow.getByRole("radio", { name: "Cara a cara" }).check({
			force: true,
		});
		for (const viewport of sizes) {
			const size = `${viewport.width}x${viewport.height}`;
			await appWindow.setViewportSize(viewport);
			await expectNoScroll(appWindow, size);
			await expectFaceToFaceToFill(appWindow, size);
		}
		await appWindow.getByRole("radio", { name: "Mapa" }).check({ force: true });
		await appWindow.setViewportSize({ width: 1366, height: 768 });
		checked++;
	});
	expect(checked).toBe(1);
});

/** Largest empty band allowed between a screen's panels and its footer or page end. */
const MAX_GAP = 32;

/**
 * Each panel reaches down to the screen's footer, or to the end of the page
 * when the screen has none: the panels grow with the window (#503, #876).
 */
async function expectPanelsToFill(page: Page, panels: Locator[], size: string) {
	const limit = await page.evaluate(() => {
		const flow = document.querySelector("main section") as HTMLElement;
		const footer = flow.querySelector(":scope > footer");
		if (footer) return footer.getBoundingClientRect().top;
		const padding = Number.parseFloat(getComputedStyle(flow).paddingBottom);
		return flow.getBoundingClientRect().bottom - padding;
	});
	for (const panel of panels) {
		// The panel around the element, or the element itself outside one.
		const box = await panel.evaluate((node) => {
			const flow = document.querySelector("main section");
			const own = node.closest("section");
			return (own && own !== flow ? own : node)
				.getBoundingClientRect()
				.toJSON();
		});
		expect(limit - bottom(box), size).toBeLessThanOrEqual(MAX_GAP);
		expect(bottom(box), size).toBeLessThanOrEqual(limit + 1);
	}
}

test("#876: side and order, roles, game plan and results fill the window at every size", async ({
	electronApp,
	appWindow,
}) => {
	test.setTimeout(300_000);
	await appWindow.setViewportSize({ width: 1366, height: 768 });
	const panels: Partial<Record<string, () => Locator[]>> = {
		"side-choice": () => [
			appWindow.getByRole("radiogroup", { name: /^Elección de / }),
			appWindow.getByRole("region", { name: "Serie", exact: true }),
		],
		// Map 3: the champions fearless locks take a third of the column.
		"side-locked": () => [
			appWindow.getByRole("region", { name: "Campeones bloqueados" }),
			appWindow.getByRole("region", { name: "Serie", exact: true }),
		],
		roles: () => [
			appWindow.getByRole("region", { name: "Quinteto de Forge" }),
			appWindow.getByRole("region", { name: "Quinteto de Shoal" }),
		],
		// #355: what both compositions go for sits under the levers.
		"game-plan": () => [
			appWindow.getByRole("group", { name: "Composición rival" }),
		],
		"game-result": () => [
			appWindow.getByRole("table", { name: "Resumen de equipo" }),
			appWindow.getByRole("img", { name: /^Ventaja de oro por minuto/ }),
		],
		"series-result": () => [
			// #1081: the recap is as tall as its maps, so only the differences fill.
			appWindow.getByRole("table", { name: "Diferencias por rol" }),
		],
	};
	const seen = new Set<string>();
	await playQuickDraftBo5(electronApp, appWindow, async (screen) => {
		const parts = panels[screen];
		if (!parts) return;
		for (const viewport of sizes) {
			const size = `${screen} ${viewport.width}x${viewport.height}`;
			await appWindow.setViewportSize(viewport);
			await expectNoScroll(appWindow, size);
			await expectPanelsToFill(appWindow, parts(), size);
			if (screen.startsWith("side-"))
				await expectSideCentred(appWindow, size);
		}
		await appWindow.setViewportSize({ width: 1366, height: 768 });
		seen.add(screen);
	});
	expect([...seen].sort()).toEqual(Object.keys(panels).sort());
});
