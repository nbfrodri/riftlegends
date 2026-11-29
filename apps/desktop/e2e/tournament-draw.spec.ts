import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// SO15 (plan 12 §6, #628, #677): with the presets of Torneo, the hub shows the
// bracket of each stage without page scroll. A drawn round carries each team's
// league but no tier (a First Stand group keeps its pot for the tooltip and
// the reading, #648), and only the stage that decides the tournament crowns
// its champion, in a column of its own right of the final.

test.use({
	systemLocale: "es-ES",
	appEnv: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
	seedAssetCache: true,
});

const SIZES = [
	[1280, 720],
	[1366, 768],
] as const;

async function startPreset(page: Page, preset: string) {
	// The seeded cache lacks the official sounds and the network is off (#555).
	await page
		.getByRole("button", { name: "Continuar", exact: true })
		.click({ timeout: 15_000 });
	await page
		.getByRole("navigation", { name: "Secciones del club" })
		.getByRole("button", { name: "Torneo" })
		.click();
	await page
		.getByRole("radiogroup", { name: "Formato" })
		.getByRole("radio", { name: preset, exact: true })
		.check({ force: true });
	await page.getByRole("button", { name: "Empezar torneo" }).click();
}

const bracketOf = (page: Page) =>
	page.getByRole("group", { name: "Cuadro", exact: true });

async function showBracket(page: Page, stage: RegExp | "last") {
	await page.getByRole("combobox", { name: "Fase" }).click();
	const options = page.getByRole("option");
	await (stage === "last"
		? options.last()
		: options.filter({ hasText: stage }).first()
	).click();
	await page
		.getByRole("radiogroup", { name: "Vista" })
		.getByRole("radio", { name: "Cuadro" })
		.check({ force: true });
	return bracketOf(page);
}

/** None of the containers scrolls. */
async function expectNoScroll(...containers: Locator[]) {
	for (const container of containers) {
		const size = await container.evaluate((el) => ({
			width: el.clientWidth,
			height: el.clientHeight,
			scrollWidth: el.scrollWidth,
			scrollHeight: el.scrollHeight,
		}));
		expect([size.scrollWidth, size.scrollHeight], String(container)).toEqual([
			size.width,
			size.height,
		]);
	}
}

/** No series card or champion box covers another. */
async function expectNoOverlap(bracket: Locator) {
	const boxes = await bracket
		.locator('[data-match], [role="status"]')
		.evaluateAll((nodes) =>
			nodes.map((node) => {
				const { left, top, right, bottom } = node.getBoundingClientRect();
				return { left, top, right, bottom };
			}),
		);
	for (const [i, a] of boxes.entries())
		for (const b of boxes.slice(i + 1))
			expect(
				a.left < b.right &&
					b.left < a.right &&
					a.top < b.bottom &&
					b.top < a.bottom,
			).toBe(false);
}

async function shot(page: Page, name: string) {
	if (process.env.RIFT_DRAW_SHOTS)
		await page.screenshot({ path: `${process.env.RIFT_DRAW_SHOTS}/${name}` });
}

/** The advance stops at each draw (SV20); skip each ceremony until `done`. */
async function skipCeremonies(page: Page, done: Locator) {
	const ceremony = page.getByRole("dialog", { name: /^Sorteo / });
	for (;;) {
		await expect(done.or(ceremony)).toBeVisible({ timeout: 120_000 });
		if (await done.isVisible()) return;
		await ceremony.getByRole("button", { name: "Saltar", exact: true }).click();
		await ceremony
			.getByRole("button", { name: "Continuar", exact: true })
			.click();
		await expect(ceremony).toBeHidden();
	}
}

for (const [width, height] of SIZES) {
	test(`the MSI bracket shows the leagues of the draw, without tiers, at ${width}x${height}`, async ({
		appWindow: page,
	}) => {
		test.setTimeout(240_000);
		await page.setViewportSize({ width, height });
		await startPreset(page, "MSI");
		// The play-in is over when «Hasta fin de fase» is enabled again with the bracket next.
		const advance = page.getByRole("group", { name: "Avance" });
		await advance.getByRole("button", { name: "Hasta fin de fase" }).click();
		// The advance stops at the bracket draw (SV20); its ceremony is not under test here.
		const ceremony = page.getByRole("dialog", {
			name: "Sorteo del cuadro, MSI",
		});
		await ceremony
			.getByRole("button", { name: "Saltar", exact: true })
			.click({ timeout: 120_000 });
		await ceremony
			.getByRole("button", { name: "Continuar", exact: true })
			.click();
		await expect(ceremony).toBeHidden();
		const bracket = await showBracket(page, /Cuadro|Bracket/);
		const drawn = bracket.getByRole("button", {
			name: /: [^,]+, [A-Z]+, contra [^,]+, [A-Z]+$/,
		});
		await expect(drawn).toHaveCount(4, { timeout: 60_000 });
		await expect(page.getByText(/Sorteo por niveles/)).toHaveCount(0);
		await expect(bracket.getByText(/^N[1-4]$/)).toHaveCount(0);
		await expect(bracket.getByRole("button", { name: /nivel/ })).toHaveCount(0);
		await expectNoScroll(page.getByRole("main"), bracket);
		const cardWidths = await bracket
			.getByRole("button")
			.evaluateAll((cards) =>
				cards.map((card) => card.getBoundingClientRect().width),
			);
		expect(new Set(cardWidths)).toEqual(new Set([168]));
		await shot(page, `champ-msi-${width}x${height}.png`);
	});

	test(`First Stand crowns its champion only in the final stage at ${width}x${height}`, async ({
		appWindow: page,
	}) => {
		test.setTimeout(300_000);
		await page.setViewportSize({ width, height });
		await startPreset(page, "First Stand");
		await page
			.getByRole("group", { name: "Avance" })
			.getByRole("button", { name: "Todo el torneo" })
			.click();
		const done = page.getByRole("button", {
			name: "Ver el torneo",
			exact: true,
		});
		await skipCeremonies(page, done);
		await done.click();

		// A GSL group, played out: no champion and nothing covered.
		const group = await showBracket(page, /Grupo A/);
		await expect(group.getByRole("button")).toHaveCount(5, {
			timeout: 60_000,
		});
		await expect(group.getByRole("status")).toHaveCount(0);
		await expect(group.getByText("Campeón", { exact: true })).toHaveCount(0);
		await expectNoOverlap(group);
		await expectNoScroll(page.getByRole("main"), group);
		await shot(page, `champ-gsl-${width}x${height}.png`);

		// #648: the opening round of the group carries each team's league; its
		// pot is only in the reading and in the tooltip, never on the card.
		const potted = group.getByRole("button", {
			name: /^[^,:]+, [A-Z]+, bombo [1-4], contra [^,]+, [A-Z]+, bombo [1-4], \d a \d$/,
		});
		await expect(potted).toHaveCount(2);
		await expect(group.getByText(/^B[1-4]$/)).toHaveCount(0);
		await expect(group.getByText(/bombo/i)).toHaveCount(0);
		await expect(page.getByText(/Sorteo por bombos/)).toHaveCount(0);
		// By lines, under the card: it never covers the stage selector.
		await potted.first().hover();
		const tooltip = page.getByRole("tooltip");
		await expect(tooltip).toContainText(/^[^,]+ contra [^,]+/);
		await expect(tooltip.getByRole("row")).toHaveCount(2);
		await expect(tooltip.getByRole("row").first()).toContainText(/Bombo [1-4]/);
		const [cardBox, tipBox, stageBox] = await Promise.all([
			potted.first().boundingBox(),
			tooltip.boundingBox(),
			page.getByRole("combobox", { name: "Fase" }).boundingBox(),
		]);
		expect(tipBox?.y).toBeGreaterThan(
			(cardBox?.y ?? 0) + (cardBox?.height ?? 0),
		);
		expect(tipBox?.y).toBeGreaterThan(
			(stageBox?.y ?? 0) + (stageBox?.height ?? 0),
		);
		await shot(page, `gsl-pot-tooltip-${width}x${height}.png`);
		await page.mouse.move(0, 0);

		// The last stage: the champion right of the final, level with it. A
		// wide bracket may scroll inside its panel, never the page.
		const final = await showBracket(page, "last");
		const champion = final.getByRole("status");
		await expect(champion).toContainText("Campeón", { timeout: 60_000 });
		const [card, box] = await Promise.all([
			final.getByRole("button", { name: /^Final:/ }).boundingBox(),
			champion.locator(":scope > :last-child").boundingBox(),
		]);
		expect(box?.x).toBeGreaterThan((card?.x ?? 0) + (card?.width ?? 0));
		expect(box?.y).toBeCloseTo(card?.y ?? 0, 0);
		await expectNoOverlap(final);
		await expectNoScroll(page.getByRole("main"));
		await shot(page, `champ-final-${width}x${height}.png`);
	});
}
