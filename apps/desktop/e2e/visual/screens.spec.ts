import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import {
	chooseLastSide,
	playQuickDraftBo5,
	seedNextSeries,
} from "../quick-draft-flow";
import { captureHovered, captureScreen } from "./capture";

test.skip(
	process.platform !== "linux",
	"Baselines are only valid on the Linux CI image (font rasterisation)",
);

test.use({ systemLocale: "es-ES" });

test.beforeEach(async ({ appWindow }) => {
	await appWindow.setViewportSize({ width: 1366, height: 768 });
	await expect(
		appWindow.getByRole("navigation", { name: "Menú principal" }),
	).toBeVisible();
});

const goTo = async (page: Page, section: string) => {
	if (section === "Mercado")
		await page.getByRole("button", { name: "Sandbox" }).click();
	await page.getByRole("button", { name: section, exact: true }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(section);
};

test("Main menu", async ({ appWindow }) => {
	await captureScreen(appWindow, "main-menu.png");
});

test("Main menu with a Caja tooltip", async ({ appWindow, electronApp }) => {
	await appWindow.emulateMedia({ reducedMotion: "reduce" });
	await captureHovered(
		electronApp,
		"main-menu-tooltip.png",
		appWindow.getByRole("button", { name: "Cerrar" }),
	);
	await expect(appWindow.getByRole("tooltip")).toContainText("Cerrar");
});

test("Mercado in Sandbox", async ({ appWindow }) => {
	await goTo(appWindow, "Mercado");
	await expect(
		appWindow.getByRole("table", { name: "Jugadores disponibles" }),
	).toBeVisible();
	await captureScreen(appWindow, "mercado.png");
});

const filterDatabase = async (page: Page) => {
	await goTo(page, "Base de datos");
	const panel = page.getByRole("complementary", { name: "Filtros" });
	await panel
		.getByRole("group", { name: "Posición" })
		.getByRole("button", { name: "Mid" })
		.click();
	await expect(
		page.getByRole("list", { name: "Filtros activos" }),
	).toBeVisible();
	await page.mouse.move(0, 0);
};

test("Base de datos: players with the filter panel", async ({ appWindow }) => {
	await filterDatabase(appWindow);
	await captureScreen(appWindow, "base-de-datos-jugadores.png");
});

test("Base de datos: player card", async ({ appWindow }) => {
	await appWindow.emulateMedia({ reducedMotion: "reduce" });
	await filterDatabase(appWindow);
	await appWindow.getByRole("row", { name: /Kilnara/ }).click();
	await expect(
		appWindow.getByRole("dialog", { name: "Ficha de jugador: Kilnara" }),
	).toBeVisible();
	await captureScreen(appWindow, "base-de-datos-ficha.png");
});

test("Base de datos: teams", async ({ appWindow }) => {
	await goTo(appWindow, "Base de datos");
	await appWindow
		.getByRole("radiogroup", { name: "Sección" })
		.getByText("Equipos")
		.click();
	await expect(
		appWindow.getByRole("list", { name: "Todos los equipos" }),
	).toBeVisible();
	await appWindow.mouse.move(0, 0);
	await captureScreen(appWindow, "base-de-datos-equipos.png");
});

const filterMarket = async (page: Page) => {
	await goTo(page, "Mercado");
	const panel = page.getByRole("complementary", { name: "Filtros" });
	await panel
		.getByRole("group", { name: "Posición" })
		.getByRole("button", { name: "Mid" })
		.click();
	await panel.getByRole("button", { name: "Top nivel" }).click();
	await expect(
		page.getByRole("list", { name: "Filtros activos" }),
	).toBeVisible();
	await page.mouse.move(0, 0);
};

test("Mercado with the filter panel, a preset and the color scale", async ({
	appWindow,
}) => {
	await filterMarket(appWindow);
	await captureScreen(appWindow, "mercado-filters.png");
});

test("Mercado filters fit the minimum window", async ({ appWindow }) => {
	await appWindow.setViewportSize({ width: 1280, height: 720 });
	await filterMarket(appWindow);
	await captureScreen(appWindow, "mercado-filters-1280.png");
});

test.describe("Campeones", () => {
	test.use({ appEnv: { RIFT_E2E_CONTENT: "fictional" } });

	test("Campeones with the Top tier list", async ({ appWindow }) => {
		await goTo(appWindow, "Campeones");
		await expect(
			appWindow.getByRole("button", { name: "Cragbell" }),
		).toBeVisible();
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "campeones-top.png");
	});

	test("Campeones with the full list", async ({ appWindow }) => {
		await goTo(appWindow, "Campeones");
		await appWindow
			.getByRole("radiogroup", { name: "Vista" })
			.getByText("Lista completa")
			.click();
		await expect(
			appWindow
				.getByRole("list", { name: "Todos los campeones" })
				.getByRole("button", { name: "Cragbell" }),
		).toBeVisible();
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "campeones-lista.png");
	});

	test("Campeones with a champion's detail open", async ({ appWindow }) => {
		await goTo(appWindow, "Campeones");
		await appWindow.getByRole("button", { name: "Rimefoil" }).click();
		const detail = appWindow.getByRole("region", {
			name: "Ficha de campeón: Rimefoil",
		});
		await expect(
			detail.getByRole("region", { name: "Aporta a composiciones de" }),
		).toBeVisible();
		await expect(
			detail.getByRole("region", { name: "Pierde contra" }),
		).toContainText("Brassburrow");
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "campeones-detalle.png");
	});
});

const SETTINGS_TABS = [
	["General", "ajustes.png"],
	["Pantalla", "ajustes-pantalla.png"],
	["Sonido", "ajustes-sonido.png"],
	["Partida", "ajustes-partida.png"],
	["Datos", "ajustes-datos.png"],
	["Atajos", "ajustes-atajos.png"],
	["Créditos", "creditos.png"],
] as const;

test("Ajustes, one capture per tab", async ({ appWindow }) => {
	await goTo(appWindow, "Ajustes");
	for (const [tab, file] of SETTINGS_TABS) {
		await appWindow.getByRole("tab", { name: tab }).click();
		await expect(appWindow.getByRole("tab", { name: tab })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		if (tab === "Datos") {
			// Offline E2E: the startup sync settles on "not downloaded".
			const content = appWindow.getByRole("region", { name: "Contenido" });
			await expect(content.getByText(/^Sin descargar\./)).toBeVisible();
			await captureScreen(appWindow, "ajustes-contenido.png", content);
		}
		if (tab === "Créditos") {
			await expect(
				appWindow.getByRole("region", { name: "Aviso legal" }),
			).toContainText("isn't endorsed by Riot Games");
		}
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, file);
	}
});

test.describe("Quick draft", () => {
	test.use({ appEnv: { RIFT_E2E_CORE: "1" } });

	test("#419: the turn timer as a bar on the draft board", async ({
		electronApp,
		appWindow,
	}) => {
		await appWindow.emulateMedia({ reducedMotion: "reduce" });
		await appWindow.getByRole("button", { name: "Draft rápido" }).click();
		await seedNextSeries(electronApp, 198);
		await appWindow.getByRole("radio", { name: "Activado" }).check({
			force: true,
		});
		await appWindow.getByRole("button", { name: "Empezar serie" }).click();
		await chooseLastSide(appWindow);
		await appWindow.getByRole("button", { name: "Confirmar decisión" }).click();
		// Freeze the clock the countdown reads so the bar stays full (30 s left).
		await appWindow.evaluate(() => {
			const now = performance.now();
			performance.now = () => now;
		});
		await appWindow.getByRole("button", { name: "Ir al draft" }).click();
		await expect(appWindow.getByRole("timer")).toContainText("00:30");
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "quick-draft-timer.png");
	});

	test("E2: captures the screens of a seeded Bo5", async ({
		electronApp,
		appWindow,
	}) => {
		// A whole Bo5 with the AI pauses takes over a minute; leave room for slow CI.
		test.setTimeout(240_000);
		await appWindow.emulateMedia({ reducedMotion: "reduce" });
		await playQuickDraftBo5(electronApp, appWindow, async (screen) => {
			if (screen === "game-result") {
				// Wait for the series summary to populate all five roles.
				const gaps = appWindow.getByRole("table", {
					name: "Diferencias por rol",
				});
				await expect(gaps.getByRole("row")).toHaveCount(6);
			}
			// The draft timer is off, and the match clock stops at the final frame.
			await appWindow.mouse.move(0, 0);
			await captureScreen(appWindow, `quick-draft-${screen}.png`);
			if (screen === "draft") {
				const tile = appWindow
					.getByRole("group", { name: "Campeones", exact: true })
					.getByRole("button", { name: /^Rimefoil/ });
				await tile.focus();
				await appWindow.keyboard.press("i");
				const card = appWindow.getByRole("region", {
					name: "Ficha de campeón: Rimefoil",
				});
				await expect(
					card.getByRole("heading", { name: "Pierde contra" }),
				).toBeVisible();
				await captureScreen(appWindow, "quick-draft-champion-card.png");
				await appWindow.keyboard.press("Escape");
				// Tidewren sits on either side depending on the seeded side choice.
				await appWindow
					.getByRole("region", { name: /^Lado (azul|rojo)/ })
					.getByRole("button", { name: /Tidewren/ })
					.click();
				const playerCard = appWindow.getByRole("group", {
					name: /Ficha de jugador/,
				});
				const wasOpen = await playerCard.evaluate(
					(element) => (element as HTMLDetailsElement).open,
				);
				if (!wasOpen) await playerCard.locator("summary").click();
				await expect(playerCard.getByText("Mecánicas")).toBeVisible();
				await appWindow.mouse.move(0, 0);
				// The whole window: the open card drops over the board (#430).
				await captureScreen(appWindow, "quick-draft-player-card.png");
				if (!wasOpen) await playerCard.locator("summary").click();
				// #407: the AI read, latest decision first, dropping over the board.
				// Selecting the player opens the card; close it so only the AI read shows.
				if (await playerCard.evaluate((e) => (e as HTMLDetailsElement).open))
					await playerCard.locator("summary").first().click();
				const aiRead = appWindow.getByRole("group", {
					name: "Lectura de la IA",
				});
				const aiWasOpen = await aiRead.evaluate(
					(element) => (element as HTMLDetailsElement).open,
				);
				if (!aiWasOpen) await aiRead.locator("summary").first().click();
				await expect(
					aiRead.getByRole("list", { name: "Motivos" }).first(),
				).toBeVisible();
				await appWindow.mouse.move(0, 0);
				await captureScreen(appWindow, "quick-draft-ai-read.png");
				if (!aiWasOpen) await aiRead.locator("summary").first().click();
				// #435: a selected champion previews in the picking row until it is
				// confirmed; with reduced motion it is marked instead of pulsing.
				await appWindow
					.getByRole("group", { name: "Campeones", exact: true })
					.getByRole("button", { disabled: false })
					.first()
					.click();
				await expect(appWindow.locator("[data-pending]")).toContainText(
					"Eligiendo",
				);
				await appWindow.mouse.move(0, 0);
				await captureScreen(appWindow, "quick-draft-pick-preview.png");
			}
			if (screen === "match") {
				const panel = appWindow.getByRole("radiogroup", { name: "Panel" });
				await panel.getByRole("radio", { name: "Cara a cara" }).check();
				// #433: one long handle, cut without moving the pictures.
				await appWindow
					.locator("[data-lane-player] [data-part=name] > span")
					.first()
					.evaluate((handle) => {
						handle.textContent = "Averyveryveryverylonghandlethatneverends";
					});
				await appWindow.mouse.move(0, 0);
				await captureScreen(appWindow, "quick-draft-face-to-face.png");
				await panel.getByRole("radio", { name: "Mapa" }).check();
			}
			// Reduced motion starts the replay at its final frame. Re-enable
			// motion before playing so the shared flow can use Skip to end.
			if (screen === "game-plan") {
				await appWindow.emulateMedia({ reducedMotion: "no-preference" });
			}
		});
	});
});

// Plan 31, E2: the competition screens. The exhibition season takes its seed
// from the renderer (a random one), so a fixed one is stubbed in before the
// first visit; a tournament has a seed field of its own.
const SEASON_SEED = 198;

const pinSeasonSeed = (page: Page) =>
	page.evaluate((seed) => {
		const original = crypto.getRandomValues.bind(crypto) as (
			array: ArrayBufferView,
		) => ArrayBufferView;
		const pinned = (array: ArrayBufferView) => {
			if (array instanceof Uint32Array && array.length === 1) {
				array[0] = seed;
				return array;
			}
			return original(array);
		};
		crypto.getRandomValues = pinned as typeof crypto.getRandomValues;
	}, SEASON_SEED);

const nav = (page: Page) =>
	page.getByRole("navigation", { name: "Menú principal" });

const checkRadio = (page: Page, group: string, name: string) =>
	page
		.getByRole("radiogroup", { name: group })
		.getByRole("radio", { name })
		.check({ force: true });

test.describe("Competición", () => {
	test.beforeEach(async ({ appWindow }) => {
		await pinSeasonSeed(appWindow);
		await nav(appWindow).getByRole("button", { name: "Sandbox" }).click();
		await expect(
			appWindow
				.getByRole("list", { name: "Competiciones" })
				.getByRole("heading", { name: "Liga Rift" }),
		).toBeVisible({ timeout: 30_000 });
		// Play the regular stage so the standings, the calendar and the teams have results.
		const advance = appWindow.getByRole("group", { name: "Avance" });
		await advance.getByRole("button", { name: /^Hasta fin de fase/ }).click();
		const progress = appWindow.getByRole("progressbar", {
			name: "Avance de la temporada",
		});
		await expect(progress).toBeVisible();
		await expect(progress).toBeHidden({ timeout: 60_000 });
		await expect(
			advance.getByRole("button", { name: "Jugar día" }),
		).toBeEnabled();
	});

	const openHub = async (page: Page) => {
		await page.getByRole("button", { name: "Abrir Liga Rift" }).click();
		await expect(
			page.getByRole("table", { name: /^Clasificación: / }),
		).toBeVisible();
	};

	test("overview after the regular stage", async ({ appWindow }) => {
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "competition-overview.png");
	});

	test("hub standings", async ({ appWindow }) => {
		await openHub(appWindow);
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "competition-standings.png");
	});

	for (const [view, label] of [
		["day", "Día"],
		["week", "Semana"],
		["month", "Mes"],
	] as const) {
		test(`calendar, ${view} view`, async ({ appWindow }) => {
			await appWindow.emulateMedia({ reducedMotion: "reduce" });
			await openHub(appWindow);
			await checkRadio(appWindow, "Vista", "Calendario");
			await checkRadio(appWindow, "Vista del calendario", label);
			await expect(
				view === "day"
					? appWindow.getByRole("list", { name: /\d{4}/ })
					: appWindow.getByRole("grid"),
			).toBeVisible();
			await appWindow.mouse.move(0, 0);
			await captureScreen(appWindow, `competition-calendar-${view}.png`);
		});
	}

	test("team page", async ({ appWindow }) => {
		await openHub(appWindow);
		await appWindow
			.getByRole("table", { name: /^Clasificación: / })
			.locator('tr[data-row-id="forge"]')
			.click();
		await expect(
			appWindow.getByRole("heading", { level: 1, name: "Forge" }),
		).toBeVisible();
		await expect(
			appWindow.getByRole("table", { name: "Plantilla" }),
		).toBeVisible();
		await expect(appWindow.getByRole("list", { name: "Forma" })).toBeVisible();
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "competition-team.png");
	});
});

test.describe("Torneo", () => {
	// A watch-only tournament with a fixed seed, played to its champion.
	const playTournament = async (
		page: Page,
		block?: string,
		knockout?: string,
	) => {
		await nav(page).getByRole("button", { name: "Torneo" }).click();
		const start = page.getByRole("button", {
			name: "Empezar torneo",
			exact: true,
		});
		await expect(start).toBeVisible();
		if (block) {
			await page.getByRole("combobox", { name: "Bloque" }).click();
			await page.getByRole("option", { name: block, exact: true }).click();
		}
		if (knockout) await checkRadio(page, "Eliminatoria", knockout);
		const seed = page.getByRole("textbox", { name: "Semilla" });
		await seed.fill(String(SEASON_SEED));
		return start;
	};

	const runToChampion = async (page: Page, start: Locator) => {
		await start.click();
		await page
			.getByRole("group", { name: "Avance" })
			.getByRole("button", { name: /^Todo el torneo/ })
			.click();
		await expect(page.getByText(/^Campeón de /)).toBeVisible({
			timeout: 120_000,
		});
		await expect(page.getByText("MVP de la serie")).toBeVisible();
		await page.mouse.move(0, 0);
	};

	test.describe.configure({ timeout: 180_000 });

	test("setup", async ({ appWindow }) => {
		await playTournament(appWindow);
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "tournament-setup.png");
	});

	test("double elimination: champion and bracket", async ({ appWindow }) => {
		await appWindow.emulateMedia({ reducedMotion: "reduce" });
		const start = await playTournament(appWindow, "Eliminación doble");
		await runToChampion(appWindow, start);
		await captureScreen(appWindow, "tournament-champion.png");
		await appWindow.getByRole("button", { name: "Ver el torneo" }).click();
		await checkRadio(appWindow, "Vista", "Cuadro");
		await expect(
			appWindow.getByRole("group", { name: "Cuadro" }),
		).toBeVisible();
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "competition-bracket-double.png");
	});

	test("Swiss by balance", async ({ appWindow }) => {
		await appWindow.emulateMedia({ reducedMotion: "reduce" });
		const start = await playTournament(appWindow, "Swiss", "Simple");
		await runToChampion(appWindow, start);
		await appWindow.getByRole("button", { name: "Ver el torneo" }).click();
		// The hub opens on the last stage (the knockout): pick the Swiss one.
		await appWindow.getByRole("combobox", { name: "Fase" }).click();
		await appWindow.getByRole("option", { name: "Swiss", exact: true }).click();
		await checkRadio(appWindow, "Vista", "Cuadro");
		await expect(appWindow.getByRole("group", { name: "Swiss" })).toBeVisible();
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "competition-swiss.png");
	});
});

// #1494: team selectors and the repeated-team notice, with the real leagues
// (the fictional content has no presets, so no slot can repeat a team).
test.describe("Selectores de equipo", () => {
	test.use({
		appEnv: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
		seedAssetCache: true,
	});

	test.beforeEach(async ({ appWindow }) => {
		await appWindow.emulateMedia({ reducedMotion: "reduce" });
		await appWindow
			.getByRole("button", { name: "Continuar", exact: true })
			.click({ timeout: 15_000 });
	});

	test("Draft rápido: lista con el equipo elegido", async ({ appWindow }) => {
		await appWindow.getByRole("button", { name: "Draft rápido" }).click();
		await appWindow.getByRole("combobox", { name: "Mi equipo" }).click();
		await expect(
			appWindow.getByRole("option", { selected: true }),
		).toBeVisible();
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "team-select-quick-draft.png");
	});

	test("Torneo: lista con el equipo elegido y aviso de equipo repetido", async ({
		appWindow,
	}) => {
		await nav(appWindow).getByRole("button", { name: "Torneo" }).click();
		const slot = appWindow.getByRole("combobox", { name: "LCK, puesto 2" });
		await slot.click();
		await expect(
			appWindow.getByRole("option", { selected: true }),
		).toBeVisible();
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "team-select-tournament.png");
		await appWindow
			.getByRole("group", { name: "LCK" })
			.getByRole("option")
			.first()
			.click();
		await expect(appWindow.getByRole("alert")).toBeVisible();
		await appWindow.mouse.move(0, 0);
		await captureScreen(appWindow, "tournament-duplicate-team.png");
	});
});
