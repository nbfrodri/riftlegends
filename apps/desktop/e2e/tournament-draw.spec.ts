import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { hoverTooltip } from "./hover";

// SV24 (plan 33, #716): with the MSI and First Stand presets of Torneo, the
// advance stops at the draw and opens its ceremony; «Siguiente» places one
// team, «Saltar» completes it and the hub shows what it drew. «Ver sorteo»
// repeats it from the hub.
// SO15 (plan 12 §6, #628, #677): the hub shows the bracket of each stage
// without page scroll. A drawn round carries each team's league but no tier
// (a First Stand group keeps its pot for the tooltip and the reading, #648),
// and only the stage that decides the tournament crowns its champion, in a
// column of its own right of the final.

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
		.getByRole("navigation", { name: "Menú principal" })
		.getByRole("button", { name: "Torneo" })
		.click();
	await page
		.getByRole("radiogroup", { name: "Formato" })
		.getByRole("radio", { name: preset, exact: true })
		.check({ force: true });
	await page.getByRole("button", { name: "Empezar torneo" }).click();
}

const advance = (page: Page) => page.getByRole("group", { name: "Avance" });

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

/** In each round header the name and its Bo do not touch (#1294). */
async function expectRoundTitlesApartFromBo(bracket: Locator) {
	const gaps = await bracket
		.locator("[data-round-header]")
		.evaluateAll((heads) =>
			heads.map((head) => {
				const [name, bo] = [
					head.firstElementChild,
					head.querySelector("[data-best-of]"),
				].map((el) => el?.getBoundingClientRect());
				return name && bo ? bo.left - name.right : Number.NaN;
			}),
		);
	expect(gaps.length).toBeGreaterThan(0);
	for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(8);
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

/** The ceremony fits the window and nothing in it is cut. */
async function expectCeremonyFits(page: Page, ceremony: Locator) {
	const box = await ceremony.boundingBox();
	const viewport = page.viewportSize();
	expect(box).not.toBeNull();
	expect(viewport).not.toBeNull();
	if (!box || !viewport) return;
	expect(box.x).toBeGreaterThanOrEqual(0);
	expect(box.y).toBeGreaterThanOrEqual(0);
	expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
	expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
	await expectNoScroll(ceremony);
}

/** «Siguiente» places one team and «Saltar» the rest; the caller ends it. */
async function drawAll(ceremony: Locator) {
	const ready = await ceremony
		.getByText(/^\d+ equipos por sortear$/)
		.textContent();
	const total = Number.parseInt(ready ?? "", 10);
	expect(total).toBeGreaterThan(1);
	const placed = ceremony.locator("[data-placed]");
	await expect(placed).toHaveCount(0);
	await ceremony
		.getByRole("button", { name: "Siguiente", exact: true })
		.click();
	await expect(ceremony.getByText(`Equipo 1 de ${total}`)).toBeVisible();
	await expect(placed).toHaveCount(1);
	await ceremony.getByRole("button", { name: "Saltar", exact: true }).click();
	await expect(placed).toHaveCount(total);
	await expect(ceremony.getByText(`Equipo ${total} de ${total}`)).toBeVisible();
}

/** Unordered pairs of team names, as «A | B», sorted. */
const pairs = (labels: readonly string[], pattern: RegExp) =>
	labels
		.map((label) => label.match(pattern))
		.filter((match): match is RegExpMatchArray => match !== null)
		.map(([, a, b]) => [a, b].sort().join(" | "))
		.sort();

const labelsOf = (items: Locator) =>
	items.evaluateAll((nodes) =>
		nodes.map((node) => node.getAttribute("aria-label") ?? ""),
	);

/** «Ver sorteo» opens the ceremony from the start, and «Cerrar» goes back. */
async function watchAgain(page: Page, name: string) {
	await page.getByRole("button", { name: "Ver sorteo", exact: true }).click();
	const ceremony = page.getByRole("dialog", { name });
	await expect(ceremony).toBeVisible();
	await expectCeremonyFits(page, ceremony);
	await drawAll(ceremony);
	await ceremony.getByRole("button", { name: "Cerrar", exact: true }).click();
	await expect(ceremony).toBeHidden();
}

/** Skips and closes every ceremony the advance opens until `done` shows. */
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
	test(`MSI: the advance stops at the bracket draw, the hub shows its leagues without tiers and «Ver sorteo» repeats it at ${width}x${height}`, async ({
		appWindow: page,
	}) => {
		test.setTimeout(300_000);
		await page.setViewportSize({ width, height });
		await startPreset(page, "MSI");
		// The bracket is drawn when the play-in ends, the day the stage ends.
		await advance(page)
			.getByRole("button", { name: "Hasta fin de fase" })
			.click();
		const name = "Sorteo del cuadro, MSI";
		const ceremony = page.getByRole("dialog", { name });
		await expect(ceremony).toBeVisible({ timeout: 120_000 });
		await expectCeremonyFits(page, ceremony);
		await drawAll(ceremony);
		const drawnPairs = pairs(
			await labelsOf(ceremony.locator("ul[aria-label]")),
			/^.+?: (.+) contra (.+)$/,
		);
		expect(drawnPairs).toHaveLength(4);
		await ceremony
			.getByRole("button", { name: "Continuar", exact: true })
			.click();
		await expect(ceremony).toBeHidden();

		const bracket = await showBracket(page, /Cuadro|Bracket/);
		const drawn = bracket.getByRole("button", {
			name: /: [^,]+, (?:primero|segundo) de la [A-Z]+, contra [^,]+, (?:primero|segundo) de la [A-Z]+$/,
		});
		await expect(drawn).toHaveCount(4, { timeout: 60_000 });
		await expect(drawn.getByText(/^[12]\.º$/)).toHaveCount(8);
		await expect(page.getByText(/Sorteo por niveles/)).toHaveCount(0);
		await expect(bracket.getByText(/^N[1-4]$/)).toHaveCount(0);
		await expect(bracket.getByRole("button", { name: /nivel/ })).toHaveCount(0);
		// The hub's first round is what the ceremony drew.
		expect(
			pairs(
				await labelsOf(drawn),
				/^.+?: ([^,]+), (?:primero|segundo) de la [A-Z]+, contra ([^,]+), (?:primero|segundo) de la [A-Z]+$/,
			),
		).toEqual(drawnPairs);
		await expectNoScroll(page.getByRole("main"), bracket);
		const cardWidths = await bracket
			.getByRole("button")
			.evaluateAll((cards) =>
				cards.map((card) => card.getBoundingClientRect().width),
			);
		expect(new Set(cardWidths)).toEqual(new Set([168]));
		await expectRoundTitlesApartFromBo(bracket);
		await expect(
			page.getByRole("button", { name: "Ver sorteo", exact: true }),
		).toBeVisible();
		await shot(page, `716-msi-${width}x${height}.png`);
		await watchAgain(page, name);
		await expectNoScroll(page.getByRole("main"));
	});

	test(`First Stand: the groups, drawn at the start, open before the first day and again from the hub at ${width}x${height}`, async ({
		appWindow: page,
	}) => {
		test.setTimeout(300_000);
		await page.setViewportSize({ width, height });
		await startPreset(page, "First Stand");
		await advance(page).getByRole("button", { name: "Jugar día" }).click();
		const name = "Sorteo de los grupos, First Stand";
		const ceremony = page.getByRole("dialog", { name });
		await expect(ceremony).toBeVisible({ timeout: 60_000 });
		await expectCeremonyFits(page, ceremony);
		await drawAll(ceremony);
		// The first group of the ceremony, as the hub opens on its stage.
		const groups = ceremony
			.getByRole("list")
			.filter({ has: page.locator("[data-placed]") });
		await expect(groups).toHaveCount(2);
		const firstGroup = await labelsOf(groups.first().locator("[data-placed]"));
		expect(firstGroup).toHaveLength(4);
		await ceremony
			.getByRole("button", { name: "Continuar", exact: true })
			.click();
		await expect(ceremony).toBeHidden();
		await expect(
			advance(page).getByRole("button", { name: "Jugar día" }),
		).toBeEnabled({ timeout: 120_000 });

		await page
			.getByRole("radiogroup", { name: "Vista" })
			.getByRole("radio", { name: "Cuadro" })
			.check({ force: true });
		const bracket = bracketOf(page);
		await expect(bracket).toBeVisible();
		const hubLabels = (await labelsOf(bracket.getByRole("button"))).join("\n");
		for (const team of firstGroup) expect(hubLabels).toContain(team);
		await expectNoScroll(page.getByRole("main"));
		await shot(page, `716-first-stand-${width}x${height}.png`);
		await watchAgain(page, name);
	});

	test(`Worlds: the play-in and the 16-team Swiss draw fit without scroll at ${width}x${height}`, async ({
		appWindow: page,
	}) => {
		// SV19 (plan 33, #717): the largest ceremony, round 1 of the Swiss.
		test.setTimeout(300_000);
		await page.setViewportSize({ width, height });
		await startPreset(page, "Worlds");
		await advance(page)
			.getByRole("button", { name: "Hasta fin de fase" })
			.click();
		// The title names the stage of each draw (#825).
		const ceremony = page.getByRole("dialog", {
			name: /^Sorteo del cuadro: (Play-in|Swiss), Worlds$/,
		});
		const playIn = ceremony.filter({ hasText: "4 equipos por sortear" });
		await expect(playIn).toBeVisible({ timeout: 120_000 });
		await expect(ceremony).toHaveAccessibleName(
			"Sorteo del cuadro: Play-in, Worlds",
		);
		await expectCeremonyFits(page, ceremony);
		await drawAll(ceremony);
		await ceremony
			.getByRole("button", { name: "Continuar", exact: true })
			.click();
		// The advance goes on to the end of the play-in, where the Swiss is drawn.
		const swiss = ceremony.filter({ hasText: "16 equipos por sortear" });
		await expect(swiss).toBeVisible({ timeout: 120_000 });
		await expect(ceremony).toHaveAccessibleName(
			"Sorteo del cuadro: Swiss, Worlds",
		);
		await expectCeremonyFits(page, ceremony);
		await expect(
			ceremony.getByRole("list", { name: /^Bombo [1-4]$/ }),
		).toHaveCount(4);
		await expect(ceremony.getByText(/Nivel/)).toHaveCount(0);
		await shot(page, `717-swiss-start-${width}x${height}.png`);
		await drawAll(ceremony);
		await expect(
			ceremony.getByRole("list", {
				name: /^Ronda 1, serie [1-8]: .+ contra .+$/,
			}),
		).toHaveCount(8);
		await expectCeremonyFits(page, ceremony);
		await shot(page, `717-swiss-${width}x${height}.png`);
	});

	test(`First Stand crowns its champion only in the final stage at ${width}x${height}`, async ({
		appWindow: page,
	}) => {
		test.setTimeout(300_000);
		await page.setViewportSize({ width, height });
		await startPreset(page, "First Stand");
		await advance(page).getByRole("button", { name: "Todo el torneo" }).click();
		// The advance stops at each draw (SV20); its ceremony is not under test here.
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
			name: /^[^,:]+, (?:primero|segundo) de la [A-Z]+, bombo [1-4], contra [^,]+, (?:primero|segundo) de la [A-Z]+, bombo [1-4], \d a \d$/,
		});
		await expect(potted).toHaveCount(2);
		await expect(group.getByText(/^B[1-4]$/)).toHaveCount(0);
		await expect(group.getByText(/bombo/i)).toHaveCount(0);
		await expect(page.getByText(/Sorteo por bombos/)).toHaveCount(0);
		// By lines, under the card: it never covers the stage selector.
		const tip = await hoverTooltip(potted.first());
		await expect(tip).toContainText(/^[^,]+ contra [^,]+/);
		await expect(tip.getByRole("row")).toHaveCount(2);
		await expect(tip.getByRole("row").first()).toContainText(/Bombo [1-4]/);
		const [cardBox, tipBox, stageBox] = await Promise.all([
			potted.first().boundingBox(),
			tip.boundingBox({ timeout: 5_000 }),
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
