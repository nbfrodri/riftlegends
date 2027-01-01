import type { ElectronApplication, Page } from "@playwright/test";
import type { DraftView } from "@rift-legends/contracts";
import { enterCareer } from "./career-entry-flow";
import { careerSession } from "./career-session";
import { expect, launchApp, test } from "./fixtures";

// Plan 14 (#2239), with the real core at 1280×720: Ajustes and the main menu
// leave the user's series at every step and come back to it, the menu after
// asking; once the series is decided, the sidebar is free.

const team = "forge";
const texts = {
	"es-ES": {
		expand: "Expandir",
		collapse: "Contraer",
		career: "Carrera",
		resume: "Continuar",
		settings: "Ajustes",
		back: "Volver",
		menu: "Menú principal",
		calendar: "Calendario",
		home: "Inicio",
		title: "¿Salir al menú principal?",
		stay: "Seguir jugando",
		leave: "Salir al menú",
		playing: "Tu serie está en juego.",
		play: "Jugar",
		clock: "Reloj de partida",
		unpause: "Reanudar",
		pause: "Pausar",
		skip: "Saltar al final",
		result: "Ver resultado",
		backHome: "Volver a Inicio",
		steps: {
			side: ["Lado y orden", "la elección de lado y orden del mapa 1"],
			draft: ["Draft", "el draft del mapa 1"],
			roles: ["Roles", "el reparto de roles del mapa 1"],
			plan: ["Plan de partida", "el plan de partida del mapa 1"],
		},
		saved: (place: string) => `Tu serie está guardada. Seguirás en ${place}.`,
		match: "el inicio del mapa 1",
	},
	"en-US": {
		expand: "Expand",
		collapse: "Collapse",
		career: "Career",
		resume: "Continue",
		settings: "Settings",
		back: "Back",
		menu: "Main menu",
		calendar: "Calendar",
		home: "Home",
		title: "Leave for the main menu?",
		stay: "Keep playing",
		leave: "Exit to menu",
		playing: "Your series is being played.",
		play: "Play",
		clock: "Game clock",
		unpause: "Resume",
		pause: "Pause",
		skip: "Skip to end",
		result: "View result",
		backHome: "Back to Home",
		steps: {
			side: ["Side and order", "side and order selection for game 1"],
			draft: ["Draft", "the draft for game 1"],
			roles: ["Roles", "role assignment for game 1"],
			plan: ["Game plan", "the game plan for game 1"],
		},
		saved: (place: string) =>
			`Your series is saved. You’ll resume at ${place}.`,
		match: "the start of game 1",
	},
} as const;
type Texts = (typeof texts)[keyof typeof texts];

/** The user's turn, or the end of the draft, at each step. */
const reached = {
	side: ({ turn }: DraftView) => turn?.action === "side",
	draft: ({ turn }: DraftView) => turn?.action === "ban",
	roles: ({ turn }: DraftView) => turn?.action === "roles",
	plan: ({ phase }: DraftView) => phase === "result",
};
type Step = keyof typeof reached;
const steps: readonly Step[] = ["side", "draft", "roles", "plan"];

/** Creates a career and starts its first series; the menu must be on screen. */
async function startSeries(app: ElectronApplication) {
	const game = await careerSession(app);
	const created = await game.send("career.create", {
		team,
		content: "fictional",
		seed: 5,
		name: "Forge",
		ironman: false,
	});
	const id = created.find(({ type }) => type === "career.created")?.id;
	let series: string | undefined;
	while (!series) {
		const { day } = await game.query<{ day: number }>("season.overview");
		const facts = await game.send("season.playDay", { day });
		series = facts.find(
			({ type }) => type === "competition.seriesPending",
		)?.series;
	}
	await game.send("season.playSeries", { series });
	await game.end();
	return id;
}

/** Plays the closed career's draft to the user's `step`, with the coach. */
async function draftTo(
	app: ElectronApplication,
	id: string | undefined,
	step: Step,
) {
	const game = await careerSession(app);
	await game.send("career.load", { id });
	for (;;) {
		const view = await game.query<DraftView>("draft.view");
		const mine = view.turn?.team === team;
		if ((mine || !view.turn) && reached[step](view)) break;
		await game.send("draft.ai", mine ? { coach: true } : {});
	}
	await game.end();
}

const actions = (app: ElectronApplication, page: Page, text: Texts) => {
	const sidebar = page.getByRole("complementary");
	const inSidebar = (name: string) =>
		sidebar.getByRole("button", { name, exact: true });
	const dialog = page.getByRole("alertdialog", { name: text.title });
	return {
		inSidebar,
		dialog,
		heading: (name: string) =>
			page.getByRole("heading", { level: 1, name, exact: true }),
		button: (name: string) => page.getByRole("button", { name, exact: true }),
		clock: page.getByRole("timer", { name: text.clock }),
		resume: () =>
			enterCareer(app, () =>
				page
					.getByRole("region", { name: text.career })
					.getByRole("button", { name: text.resume })
					.click(),
			),
		async throughSettings() {
			await inSidebar(text.settings).click();
			await expect(page.getByRole("alertdialog")).toHaveCount(0);
			await page.getByRole("button", { name: text.back, exact: true }).click();
		},
		/** «Menú principal», whose question says where the series goes on. */
		async leave(place: string) {
			await inSidebar(text.menu).click();
			await expect(dialog).toHaveAccessibleDescription(text.saved(place));
			await dialog.getByRole("button", { name: text.leave }).click();
			await expect(
				page.getByRole("region", { name: text.career }),
			).toBeVisible();
		},
	};
};

for (const locale of ["es-ES", "en-US"] as const)
	test.describe(locale, () => {
		test.use({ systemLocale: locale, appEnv: { RIFT_E2E_CORE: "1" } });

		test("the series goes on where it was left at each step, and frees the sidebar once decided", async ({
			appWindow: page,
			electronApp,
		}) => {
			test.setTimeout(240_000);
			await page.setViewportSize({ width: 1280, height: 720 });
			const text = texts[locale];
			const ui = actions(electronApp, page, text);
			const calendar = ui.inSidebar(text.calendar);
			await expect(
				page.getByRole("region", { name: text.career }),
			).toBeVisible();
			const id = await startSeries(electronApp);
			// The menu read its careers before this one was there.
			await page.reload();

			for (const step of steps) {
				await draftTo(electronApp, id, step);
				const [title, place] = text.steps[step];
				await ui.resume();
				await expect(ui.heading(title)).toBeVisible();
				await expect(calendar).toHaveAttribute("aria-disabled", "true");
				await expect(calendar).toHaveAccessibleDescription(text.playing);
				await expect(ui.inSidebar(text.expand)).toBeVisible();
				await ui.throughSettings();
				await expect(ui.heading(title)).toBeVisible();
				await ui.leave(place);
			}

			await ui.resume();
			await expect(ui.heading(text.steps.plan[0])).toBeVisible();
			// «Seguir jugando», focused first, and Escape change nothing.
			const menu = ui.inSidebar(text.menu);
			for (const key of ["Enter", "Escape"]) {
				await menu.press("Enter");
				await expect(ui.button(text.stay)).toBeFocused();
				await page.keyboard.press(key);
				await expect(ui.dialog).toHaveCount(0);
				await expect(menu).toBeFocused();
			}

			// Collapsed at each step above too; opened by hand, it stays so.
			await expect(ui.inSidebar(text.expand)).toBeVisible();
			await page.keyboard.press("Alt+b");
			await expect(ui.inSidebar(text.collapse)).toBeVisible();
			await ui.throughSettings();
			await expect(ui.inSidebar(text.collapse)).toBeVisible();
			await ui.inSidebar(text.collapse).click();
			await expect(ui.inSidebar(text.expand)).toBeFocused();

			// The replay waits behind Ajustes; the menu starts the map again.
			await ui.button(text.play).click();
			await expect(ui.clock).not.toHaveText("00:00");
			const before = await ui.clock.innerText();
			await ui.throughSettings();
			await expect(ui.button(text.unpause)).toBeVisible();
			const waiting = await ui.clock.innerText();
			expect(waiting >= before).toBe(true);
			await ui.leave(text.match);
			await ui.resume();
			await expect(ui.button(text.pause)).toBeVisible();
			await expect(ui.clock).toHaveText(/^00:/);

			await expect(calendar).toHaveAttribute("aria-disabled", "true");
			await ui.button(text.skip).click();
			await ui.button(text.result).click();
			await expect(ui.button(text.backHome)).toBeVisible();
			await ui.throughSettings();
			await expect(ui.button(text.backHome)).toBeVisible();
			await calendar.click();
			await expect(ui.heading(text.calendar)).toBeVisible();
			await expect(ui.inSidebar(text.collapse)).toBeVisible();
			await expect(ui.inSidebar(text.resume)).toBeEnabled();
			await menu.click();
			await expect(page.getByRole("alertdialog")).toHaveCount(0);
			await ui.resume();
			await expect(ui.heading(text.home)).toBeVisible();
		});
	});

test("a map being watched starts again after closing the app", async ({
	playwright,
}, testInfo) => {
	test.setTimeout(180_000);
	const text = texts["es-ES"];
	const launch = () =>
		launchApp(
			{ playwright },
			{
				profileDir: testInfo.outputPath("profile"),
				systemLocale: "es-ES",
				env: { RIFT_E2E_CORE: "1" },
			},
		);
	const first = await launch();
	try {
		const page = await first.firstWindow();
		await expect(page.getByRole("region", { name: text.career })).toBeVisible();
		const id = await startSeries(first);
		await draftTo(first, id, "plan");
		await page.reload();
		const ui = actions(first, page, text);
		await ui.resume();
		await ui.button(text.play).click();
		await expect(ui.clock).toBeVisible();
	} finally {
		await first.close();
	}
	const second = await launch();
	try {
		const ui = actions(second, await second.firstWindow(), text);
		await ui.resume();
		await expect(ui.clock).toHaveText(/^00:/);
		await ui.button(text.skip).click();
		await ui.button(text.result).click();
		await ui.inSidebar(text.calendar).click();
		await expect(ui.heading(text.calendar)).toBeVisible();
	} finally {
		await second.close();
	}
});
