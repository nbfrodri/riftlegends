import type { ElectronApplication, Locator, Page } from "@playwright/test";
import type { CoreBridge } from "../src/main/core-bridge";
import { enterCareer } from "./career-entry-flow";
import { expect, test } from "./fixtures";
import { toPreSeries } from "./pre-series-flow";
import {
	chooseLastSide,
	recordCore,
	seedNextSeries,
	viewAt,
} from "./quick-draft-flow";

// Plan 59 with the real core: the coach drafts for the user in the three modes
// (#1276, U8) and helps in quick draft and Torneo (#2140, U6 and U7).

test.use({ systemLocale: "es-ES", appEnv: { RIFT_E2E_CORE: "1" } });

declare const riftCore: CoreBridge;

type Core = Awaited<ReturnType<typeof recordCore>>;

const button = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) =>
	page.getByRole("heading", { level: 1, name, exact: true });
const handOver = (page: Page) => button(page, "Que draftee el coach");
const takeBack = (page: Page) => button(page, "Recuperar el control");
const help = (page: Page) => button(page, "Pedir ayuda");
const ownTurn = (page: Page) =>
	page.getByRole("heading", { name: "Elige un campeón" });

/** From «Lado y orden» to the user's first ban. */
async function toFirstBan(page: Page) {
	await expect(heading(page, "Lado y orden")).toBeVisible();
	await chooseLastSide(page);
	await button(page, "Confirmar decisión").click();
	await button(page, "Ir al draft").click();
	await expect(ownTurn(page)).toBeVisible();
}

/** Hands the first ban over, takes the draft back and hands it over for good. */
async function handOverAndBack(page: Page) {
	await handOver(page).click();
	await expect(page.getByText("Draftea", { exact: true })).toBeVisible();
	await expect(ownTurn(page)).toHaveCount(0);
	await takeBack(page).click();
	await expect(ownTurn(page)).toBeVisible();
	await handOver(page).click();
}

/** The game after the draft is the one of any draft. */
async function playToResult(page: Page) {
	await expect(heading(page, "Plan de partida")).toBeVisible({
		timeout: 60_000,
	});
	await button(page, "Jugar").click();
	await expect(heading(page, "Partida en curso")).toBeVisible();
	await button(page, "Saltar al final").click();
	await button(page, "Ver resultado").click();
	await expect(heading(page, "Resultado")).toBeVisible();
}

async function startQuickDraft(
	page: Page,
	app: ElectronApplication,
	format = "Bo1",
) {
	await button(page, "Draft rápido").click();
	await page.getByRole("radio", { name: format }).check({ force: true });
	await seedNextSeries(app, 198);
	await button(page, "Empezar serie").click();
}

test("U8: quick draft, handed over, taken back and played", async ({
	appWindow: page,
	electronApp,
}) => {
	test.setTimeout(180_000);
	await startQuickDraft(page, electronApp);
	await toFirstBan(page);
	await handOverAndBack(page);
	await playToResult(page);
});

test("U8: Torneo, with help for a ban, handed over, taken back and played", async ({
	appWindow: page,
	electronApp: _,
}) => {
	test.setTimeout(180_000);
	await page
		.getByRole("navigation", { name: "Menú principal" })
		.getByRole("button", { name: "Torneo" })
		.click();
	const choose = async (combobox: string, option: string) => {
		await page.getByRole("combobox", { name: combobox }).click();
		await page.getByRole("option", { name: option, exact: true }).click();
	};
	await choose("Bloque", "Eliminación simple");
	for (const n of [8, 7, 6, 5])
		await button(page, `Quitar equipo ${n}`).click();
	const mine =
		(await page.getByRole("combobox", { name: "Equipo 1" }).textContent()) ??
		"";
	await choose("Mi equipo", mine);
	await button(page, "Empezar torneo").click();
	const advance = page.getByRole("group", { name: "Avance" });
	const play = advance.getByRole("button", { name: "Jugar mi serie" });
	const playDay = advance.getByRole("button", {
		name: "Jugar día",
		disabled: false,
	});
	await expect(play.or(playDay)).toBeVisible();
	if (await playDay.isVisible()) await playDay.click();
	await play.click();

	await toFirstBan(page);
	await help(page).click();
	const options = page
		.getByRole("region", { name: / recomienda$/ })
		.getByRole("list", { name: / recomienda$/ })
		.getByRole("button");
	await expect(options).toHaveCount(3);
	await options.first().click();
	await button(page, "Confirmar veto").click();
	await expect(page.getByRole("region", { name: / recomienda$/ })).toHaveCount(
		0,
	);
	await expect(ownTurn(page)).toBeVisible();
	await handOverAndBack(page);
	await playToResult(page);
	await expect(button(page, "Volver al torneo")).toBeVisible();
});

test("U8, U5: the career, handed over from «Lado y orden», reopened mid-draft and seen to the end with every decision read", async ({
	appWindow: page,
	electronApp,
}) => {
	test.setTimeout(240_000);
	const core: Core = await recordCore(electronApp);
	const menu = page
		.getByRole("navigation", { name: "Menú principal" })
		.getByRole("region", { name: "Carrera" });
	await menu.getByRole("button", { name: "Nueva" }).click();
	await button(page, "Siguiente").click();
	await page.getByRole("textbox", { name: "Nombre" }).fill("Coach");
	await enterCareer(electronApp, () => button(page, "Empezar").click());
	await expect(heading(page, "Inicio")).toBeVisible();
	await toPreSeries(page);
	await button(page, "Jugar el draft").click();
	await expect(heading(page, "Lado y orden")).toBeVisible();
	const start = await core.mark();
	await handOver(page).click();
	await button(page, "Ir al draft").click();
	await expect(heading(page, "Draft")).toBeVisible();
	// The assistant will help in the career (#1626): the coach does not.
	await expect(help(page)).toHaveCount(0);

	// Left while the coach drafts: the same draft, and the user's again.
	await core.served(start, viewAt(["ban", "pick"], undefined, 2));
	await button(page, "Menú principal").click();
	await enterCareer(electronApp, () =>
		menu.getByRole("button", { name: "Continuar" }).click(),
	);
	await expect(heading(page, "Draft")).toBeVisible();
	await expect(ownTurn(page)).toBeVisible();
	await expect(help(page)).toHaveCount(0);
	const bans = page.locator('[data-ban-slot="banned"]');
	expect(await bans.count()).toBeGreaterThanOrEqual(2);

	await handOver(page).click();
	await page.getByText("Lectura de la IA", { exact: true }).click();
	const read = page
		.getByRole("list", { name: "Decisiones, la última primero" })
		.locator(":scope > li");
	// Both teams' decisions, each with its reasons.
	await expect
		.poll(() => read.count(), { timeout: 60_000 })
		.toBeGreaterThanOrEqual(6);
	const teams = await read.evaluateAll((entries) =>
		entries.map((entry) =>
			entry.querySelector("[role=img]")?.getAttribute("aria-label"),
		),
	);
	expect(new Set(teams).size).toBe(2);
	await expect(
		read.first().getByRole("heading", { name: "Motivos" }),
	).toBeVisible();
	await playToResult(page);
	await button(page, "Volver a Inicio").click();
	await expect(heading(page, "Inicio")).toBeVisible();
});

const sizes = [
	{ width: 1280, height: 720 },
	{ width: 1366, height: 768 },
	{ width: 1920, height: 1080 },
	{ width: 2560, height: 1440 },
];

/** Where the board's parts are, and that nothing scrolls. */
const layout = (page: Page) =>
	page.evaluate(() => {
		const main = document.querySelector("main") as HTMLElement;
		const box = (selector: string) => {
			const { x, y, width, height } = (
				document.querySelector(selector) as HTMLElement
			).getBoundingClientRect();
			return [x, y, width, height].map(Math.round);
		};
		return {
			page: document.documentElement.scrollHeight - innerHeight,
			main: main.scrollHeight - main.clientHeight,
			blue: box("[data-card-side=blue]"),
			red: box("[data-card-side=red]"),
			bar: box("[data-turn-bar]"),
		};
	});

/** Every button of the bar is inside it, and its big text is whole. */
const barFits = (page: Page) =>
	page.locator("[data-turn-bar]").evaluate((bar) => {
		const edge = bar.getBoundingClientRect();
		const inside = [...bar.querySelectorAll("[data-slot=button]")].every(
			(button) => {
				const box = button.getBoundingClientRect();
				return (
					box.left >= edge.left &&
					box.right <= edge.right &&
					box.top >= edge.top &&
					box.bottom <= edge.bottom
				);
			},
		);
		const text = bar.querySelector(
			"h2, [role=status], [data-rejection]",
		) as HTMLElement;
		return inside && text.scrollWidth <= text.clientWidth;
	});

test("U7: the help and the coach fit at every size and never move the board, even with a long name", async ({
	appWindow: page,
	electronApp,
}) => {
	test.setTimeout(180_000);
	await electronApp.evaluate(() => {
		const { query } = riftCore;
		riftCore.query = async (body) => {
			const answer = (await query(body)) as {
				ok: boolean;
				view?: {
					teams: { coach?: { name: string } }[];
					champions: { name: string }[];
					options: { components: { key: string; points: number }[] }[];
				};
			};
			const { kind } = JSON.parse(body) as { kind: string };
			if (kind === "series.options" && answer.view) {
				for (const { coach } of answer.view.teams)
					if (coach) coach.name = "Maximiliano Fernández de Córdoba";
				// The longest real names, one word and two.
				const names = [
					"Heimerdinger",
					"Nunu y Willump",
					"Seraphine",
					"Aurelion Sol",
					"Fiddlesticks",
					"Mordekaiser",
					"Renata Glasc",
				];
				answer.view.champions.forEach((champion, index) => {
					champion.name = names[index % names.length] ?? champion.name;
				});
			}
			// Every reason there can be in one option, and the longest ones first.
			if (kind === "draft.advice")
				for (const option of answer.view?.options ?? [])
					option.components = [
						{ key: "sideObjectives", points: 90 },
						{ key: "synergy", points: 80 },
						{ key: "lookahead", points: 70 },
						{ key: "meta", points: 60 },
						{ key: "comfort", points: 50 },
						{ key: "fearlessReserve", points: -40 },
						{ key: "crossing", points: -30 },
					];
			return answer as never;
		};
	});
	await startQuickDraft(page, electronApp);
	await toFirstBan(page);
	const boards = new Map<string, Awaited<ReturnType<typeof layout>>>();
	for (const viewport of sizes) {
		const size = `${viewport.width}x${viewport.height}`;
		await page.setViewportSize(viewport);
		const before = await layout(page);
		boards.set(size, before);
		expect(before, size).toMatchObject({ page: 0, main: 0 });
		expect(await barFits(page), size).toBe(true);

		await help(page).click();
		const panel = page.getByRole("region", { name: / recomienda$/ });
		await expect(
			panel.getByRole("list", { name: / recomienda$/ }).getByRole("button"),
		).toHaveCount(3);
		await expect(panel).toBeInViewport({ ratio: 1 });
		expect(await layout(page), size).toEqual(before);
		// Over the pool, clear of both teams and of the bars above the board.
		const box = await panel.boundingBox();
		if (!box) throw new Error("The help must show");
		expect(box.x, size).toBeGreaterThanOrEqual(
			(before.blue[0] ?? 0) + (before.blue[2] ?? 0),
		);
		expect(box.x + box.width, size).toBeLessThanOrEqual(before.red[0] ?? 0);
		expect(box.y, size).toBeGreaterThanOrEqual((before.blue[1] ?? 0) - 1);
		// Every name and reason is whole, and the rest of the reasons are at hand.
		const cut = await panel.evaluate((node) =>
			[...node.querySelectorAll("li strong, li li > span:first-child")]
				.filter((text) => text.scrollWidth > text.clientWidth)
				.map((text) => text.textContent),
		);
		expect(cut, size).toEqual([]);
		expect(
			await panel.evaluate((node) => node.scrollHeight - node.clientHeight),
			size,
		).toBe(0);
		await panel.getByText("+2", { exact: true }).first().hover();
		await expect(page.getByRole("tooltip")).toContainText(
			"Fuerza en este parche y Dominio del jugador",
		);
		await help(page).click();
		await expect(panel).toHaveCount(0);
	}
	/** The board with the coach drafting is the same one, at every size. */
	const sameBoard = async (shown: Locator) => {
		for (const viewport of sizes) {
			const size = `${viewport.width}x${viewport.height}`;
			await page.setViewportSize(viewport);
			await expect(shown, size).toBeVisible();
			expect(await layout(page), size).toEqual(boards.get(size));
			expect(await barFits(page), size).toBe(true);
		}
	};
	// The coach's ban cannot be saved: the bar says so and offers to try again.
	await electronApp.evaluate(() => {
		riftCore.send = async () => ({
			ok: false,
			error: { code: "save-failed", params: { reason: "disk-full" } },
		});
	});
	await handOver(page).click();
	await button(page, "Entendido").click();
	const bar = page.locator("[data-turn-bar]");
	await expect(bar.getByText("No se pudo guardar")).toBeVisible();
	await expect(page.getByRole("alert")).toHaveCount(0);
	const retry = button(page, "Reintentar");
	await sameBoard(retry);
	// The coach never decides, so the board stays in its hands at every size.
	await electronApp.evaluate(() => {
		riftCore.send = () => new Promise(() => {});
	});
	await retry.click();
	await expect(takeBack(page)).toBeFocused();
	await expect(retry).toHaveCount(0);
	await sameBoard(takeBack(page));
});

test.describe("at the realistic pace", () => {
	test.use({ appEnv: { RIFT_E2E_CORE: "1", RIFT_E2E_AI_PACE: "realistic" } });

	test("a double click or a held Enter hands the draft over once, and the coach's turn goes on", async ({
		appWindow: page,
		electronApp,
	}) => {
		test.setTimeout(180_000);
		await startQuickDraft(page, electronApp);
		await expect(heading(page, "Lado y orden")).toBeVisible();
		// The choice that comes back under the pointer is not confirmed.
		await handOver(page).dblclick();
		await takeBack(page).dblclick();
		await expect(page.getByRole("radiogroup")).toBeVisible();
		await toFirstBan(page);

		await handOver(page).dblclick();
		await expect(takeBack(page)).toBeVisible();
		await expect(page.locator('[data-ban-slot="banned"]')).not.toHaveCount(0);
		await expect(takeBack(page)).toBeVisible();

		await takeBack(page).click();
		await expect(ownTurn(page)).toBeVisible({ timeout: 60_000 });
		await handOver(page).focus();
		// Down three times without going up: the last two are repeats.
		for (let press = 0; press < 3; press++) await page.keyboard.down("Enter");
		await page.keyboard.up("Enter");
		await expect(takeBack(page)).toBeFocused();
	});
});
