import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// SV24 (plan 33, #716): with the MSI and First Stand presets of Torneo, the
// advance stops at the draw and opens its ceremony; «Siguiente» places one
// team, «Saltar» completes it and the hub shows what it drew. «Ver sorteo»
// repeats it from the hub. SO15 (plan 12 §6, #628) stays in the MSI test: the
// hub tells the draw of the bracket before its first series, without scroll.

test.use({
	systemLocale: "es-ES",
	appEnv: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
	seedAssetCache: true,
});

const SIZES = [
	[1280, 720],
	[1366, 768],
] as const;

async function openTournament(page: Page, width: number, height: number) {
	await page.setViewportSize({ width, height });
	// The seeded cache lacks the official sounds and the network is off (#555).
	await page
		.getByRole("button", { name: "Continuar", exact: true })
		.click({ timeout: 15_000 });
	await page
		.getByRole("navigation", { name: "Secciones del club" })
		.getByRole("button", { name: "Torneo" })
		.click();
}

const advance = (page: Page) => page.getByRole("group", { name: "Avance" });

async function expectNoScroll(container: Locator) {
	const size = await container.evaluate((el) => ({
		width: el.clientWidth,
		height: el.clientHeight,
		scrollWidth: el.scrollWidth,
		scrollHeight: el.scrollHeight,
	}));
	expect([size.scrollWidth, size.scrollHeight]).toEqual([
		size.width,
		size.height,
	]);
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

for (const [width, height] of SIZES) {
	test(`MSI: the advance stops at the bracket draw, the hub shows it and «Ver sorteo» repeats it at ${width}x${height}`, async ({
		appWindow: page,
	}) => {
		test.setTimeout(300_000);
		await openTournament(page, width, height);
		await page.getByRole("button", { name: "Empezar torneo" }).click();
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

		await page.getByRole("combobox", { name: "Fase" }).click();
		await page
			.getByRole("option", { name: /Cuadro|Bracket/ })
			.first()
			.click();
		await page
			.getByRole("radiogroup", { name: "Vista" })
			.getByRole("radio", { name: "Cuadro" })
			.check({ force: true });
		await expect(
			page.getByText("Sorteo por niveles: 1 contra 4, 2 contra 3", {
				exact: true,
			}),
		).toBeVisible({ timeout: 60_000 });
		const bracket = page.getByRole("group", { name: "Cuadro", exact: true });
		const drawn = bracket.getByRole("button", {
			name: /: .+, nivel [1-4], [A-Z]+, contra .+, nivel [1-4], [A-Z]+$/,
		});
		await expect(drawn).toHaveCount(4);
		await expect(bracket.getByText(/^N[1-4]$/)).toHaveCount(8);
		// The hub's first round is what the ceremony drew.
		expect(
			pairs(
				await labelsOf(drawn),
				/^.+?: (.+), nivel [1-4], [A-Z]+, contra (.+), nivel [1-4], [A-Z]+$/,
			),
		).toEqual(drawnPairs);
		for (const container of [page.getByRole("main"), bracket])
			await expectNoScroll(container);
		const cardWidths = await bracket
			.getByRole("button")
			.evaluateAll((cards) =>
				cards.map((card) => card.getBoundingClientRect().width),
			);
		expect(new Set(cardWidths)).toEqual(new Set([168]));
		await expect(
			page.getByRole("button", { name: "Ver sorteo", exact: true }),
		).toBeVisible();
		if (process.env.RIFT_DRAW_SHOTS)
			await page.screenshot({
				path: `${process.env.RIFT_DRAW_SHOTS}/716-msi-${width}x${height}.png`,
			});
		await watchAgain(page, name);
		await expectNoScroll(page.getByRole("main"));
	});

	test(`First Stand: the groups, drawn at the start, open before the first day and again from the hub at ${width}x${height}`, async ({
		appWindow: page,
	}) => {
		test.setTimeout(300_000);
		await openTournament(page, width, height);
		await page
			.getByRole("radiogroup", { name: "Formato" })
			.getByRole("radio", { name: "First Stand" })
			.check({ force: true });
		await page.getByRole("button", { name: "Empezar torneo" }).click();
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
		const bracket = page.getByRole("group", { name: "Cuadro", exact: true });
		await expect(bracket).toBeVisible();
		const hubLabels = (await labelsOf(bracket.getByRole("button"))).join("\n");
		for (const team of firstGroup) expect(hubLabels).toContain(team);
		await expectNoScroll(page.getByRole("main"));
		if (process.env.RIFT_DRAW_SHOTS)
			await page.screenshot({
				path: `${process.env.RIFT_DRAW_SHOTS}/716-first-stand-${width}x${height}.png`,
			});
		await watchAgain(page, name);
	});
}
