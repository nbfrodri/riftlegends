import type { ElectronApplication, Page } from "@playwright/test";
import type { CoreBridge } from "../src/main/core-bridge";
import { enterCareer } from "./career-entry-flow";
import { expect, launchApp, test } from "./fixtures";
import { chooseLastSide, makeDraftMoves, recordCore } from "./quick-draft-flow";

// Plan 14, X2 (#818), with the real core at 1280×720: a fictional career with
// a fixed seed plays one series with the draft and hands the rest to the
// coach until its split's playoffs end. Closed and opened again, «Continuar»
// shows the same standings and the same champion.

declare const riftCore: CoreBridge;

const SEED = 11;
const SIZE = { width: 1280, height: 720 };

/** Pins the seed of the next `career.create`, which the screen draws at random. */
async function pinCareerSeed(app: ElectronApplication, seed: number) {
	await app.evaluate((_, seed) => {
		const { send } = riftCore;
		riftCore.send = (body) => {
			const command = JSON.parse(body);
			if (command.kind !== "career.create") return send(body);
			riftCore.send = send;
			command.payload.seed = seed;
			Object.assign(globalThis, { pinnedSeed: seed });
			return send(JSON.stringify(command));
		};
	}, seed);
}

const button = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) =>
	page.getByRole("heading", { level: 1, name, exact: true });
const sidebarOf = (page: Page) =>
	page.getByRole("complementary", { name: "Barra lateral" });
const careerTile = (page: Page) =>
	page
		.getByRole("navigation", { name: "Menú principal" })
		.getByRole("region", { name: "Carrera" });

/** «Continuar» past the opening meeting to the user's pre-series. */
async function toPreSeries(page: Page) {
	const sidebar = sidebarOf(page);
	const dialog = page.getByRole("dialog", { name: /^Tu serie contra / });
	const meeting = page.getByRole("dialog", {
		name: "Reunión con la directiva",
	});
	await sidebar.getByRole("button", { name: "Continuar" }).click();
	await expect(dialog.or(meeting)).toBeVisible({ timeout: 60_000 });
	if (await meeting.isVisible()) {
		await meeting.getByRole("button", { name: "Cerrar" }).click();
		await sidebar.getByRole("button", { name: "Continuar" }).click();
	}
	await expect(dialog).toBeVisible({ timeout: 60_000 });
	return dialog;
}

/** Plays the user's series from its pre-series with the draft flow. */
async function playTheDraft(
	page: Page,
	core: Awaited<ReturnType<typeof recordCore>>,
) {
	const dialog = await toPreSeries(page);
	await dialog.getByRole("button", { name: "Jugar el draft" }).click();
	await expect(heading(page, "Lado y orden")).toBeVisible();
	await chooseLastSide(page);
	const from = await core.mark();
	await button(page, "Confirmar decisión").click();
	await button(page, "Ir al draft").click();
	await makeDraftMoves(page, undefined, { core, from });
	await expect(heading(page, "Roles")).toBeVisible();
	await button(page, "Confirmar reparto").click();
	await expect(heading(page, "Plan de partida")).toBeVisible();
	await button(page, "Jugar").click();
	await button(page, "Saltar al final").click();
	await button(page, "Ver resultado").click();
	await expect(heading(page, "Resultado")).toBeVisible();
	await button(page, "Volver a Inicio").click();
	await expect(heading(page, "Inicio")).toBeVisible();
}

/** «Al llegar tu serie: Simular», so the coach plays the rest. */
async function delegate(page: Page) {
	await sidebarOf(page).getByRole("button", { name: "Ajustes" }).click();
	await page.getByRole("tab", { name: "Partida" }).click();
	await page
		.getByRole("radiogroup", { name: "Al llegar tu serie" })
		.getByText("Simular", { exact: true })
		.click();
	await button(page, "Volver").click();
	await expect(heading(page, "Inicio")).toBeVisible();
}

/**
 * «Continuar» until the season is over, closing each board meeting; the last
 * one gives the verdict of the split, once its playoffs end.
 */
async function playToTheEnd(page: Page) {
	const sidebar = sidebarOf(page);
	const meeting = page.getByRole("dialog", {
		name: "Reunión con la directiva",
	});
	const over = page.getByRole("main").getByText(/^Temporada \d+ terminada$/);
	let verdict = false;
	const close = async () => {
		if (/Objetivo (no )?cumplido:/.test((await meeting.textContent()) ?? ""))
			verdict = true;
		await meeting.getByRole("button", { name: "Cerrar" }).click();
	};
	// After each click, wait for a meeting or the summary: a meeting can open a
	// moment after the run ends, and a click while it opens would never land.
	// The user's own series may have left one owed already.
	for (;;) {
		if (await meeting.isVisible()) await close();
		await sidebar.getByRole("button", { name: "Continuar" }).click();
		await expect(meeting.or(over).first()).toBeVisible({ timeout: 60_000 });
		if (await meeting.isVisible()) await close();
		if (await over.isVisible()) break;
	}
	// The split's verdict opens its meeting a moment after the summary.
	if (!verdict) {
		await expect(meeting).toBeVisible();
		await close();
	}
	expect(verdict).toBe(true);
	await expect(meeting).toHaveCount(0);
}

/** The standings of Inicio and of the league, and the league's champion. */
async function standingsAndChampion(page: Page) {
	const home = page
		.getByRole("main")
		.getByRole("region", { name: /^Clasificación/ })
		.getByRole("row");
	await expect(home).not.toHaveCount(0);
	const homeRows = await home.allInnerTexts();

	await sidebarOf(page).getByRole("button", { name: "Competición" }).click();
	const card = page
		.getByRole("list", { name: "Competiciones" })
		.getByRole("listitem")
		.filter({ hasText: "Liga Rift" });
	await expect(card).toContainText(/Campeón.+$/);
	const champion = await card.textContent();
	await card.getByRole("button", { name: "Abrir Liga Rift" }).click();
	// The league page opens on its last stage, the playoffs; then the regular one.
	const rows = (stage: RegExp) =>
		page.getByRole("table", { name: stage }).getByRole("row");
	await expect(rows(/^Clasificación: Playoffs$/)).toHaveCount(5);
	const playoffs = await rows(/^Clasificación: Playoffs$/).allInnerTexts();
	await page.getByRole("combobox", { name: "Fase" }).click();
	await page.getByRole("option").first().click();
	await expect(rows(/^Clasificación: (?!Playoffs)/)).toHaveCount(9);
	const regular = await rows(/^Clasificación: /).allInnerTexts();
	return { homeRows, champion, playoffs, regular };
}

test("X2: a split played, closed and opened again shows the same standings and champion", async ({
	playwright,
}, testInfo) => {
	test.setTimeout(300_000);
	const profileDir = testInfo.outputPath("profile");
	const open = () =>
		launchApp(
			{ playwright },
			{ profileDir, systemLocale: "es-ES", env: { RIFT_E2E_CORE: "1" } },
		);

	let app = await open();
	let page: Page;
	let before: Awaited<ReturnType<typeof standingsAndChampion>>;
	try {
		page = await app.firstWindow();
		await page.setViewportSize(SIZE);
		const core = await recordCore(app);
		await pinCareerSeed(app, SEED);
		await careerTile(page).getByRole("button", { name: "Nueva" }).click();
		await page.getByRole("button", { name: "Siguiente" }).click();
		await page.getByRole("textbox", { name: "Nombre" }).fill("Split");
		await enterCareer(app, () => button(page, "Empezar").click());
		await expect(heading(page, "Inicio")).toBeVisible();
		expect(
			await app.evaluate(
				() => (globalThis as { pinnedSeed?: number }).pinnedSeed,
			),
		).toBe(SEED);

		await playTheDraft(page, core);
		await delegate(page);
		await playToTheEnd(page);
		before = await standingsAndChampion(page);
	} finally {
		await app.close();
	}

	app = await open();
	try {
		page = await app.firstWindow();
		await page.setViewportSize(SIZE);
		await enterCareer(app, () =>
			careerTile(page).getByRole("button", { name: "Continuar" }).click(),
		);
		await expect(heading(page, "Inicio")).toBeVisible();
		await expect(
			page.getByRole("main").getByText(/^Temporada \d+ terminada$/),
		).toBeVisible();
		expect(await standingsAndChampion(page)).toEqual(before);
	} finally {
		await app.close();
	}
});
