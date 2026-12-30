import {
	CONTRACT_VERSION,
	type ContentDatabase,
} from "@rift-legends/contracts";
import { RouterProvider } from "@tanstack/react-router";
import {
	cleanup,
	fireEvent,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test } from "vitest";
import { client, restUntilSeries } from "../src/core-host/career.fixtures";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import { careersCore } from "./careers-core";
import { fakeAssets } from "./fake-assets";
import { renderWithCore } from "./season-core";

// Plan 14, #813: the career's layout. «Continuar» hands it the loaded session;
// its sidebar holds only the career's sections, its team and its date (M3,
// M4); «Menú principal» ends the session (M5); the competition screens read
// the career's season (K1).

afterEach(cleanup);
beforeEach(() => localStorage.clear());

const careers = careersCore();

const sections = {
	es: [
		"Inicio",
		"Correo",
		"Mi club",
		"Calendario",
		"Plantilla",
		"Staff",
		"Mercado",
		"Finanzas",
		"Competición",
		"Ranking",
		"Campeones",
		"Base de datos",
		"Tu trayectoria",
		"Entrenamiento",
		"Noticias",
		"Historial",
		"Ajustes",
		"Menú principal",
	],
	en: [
		"Home",
		"Mail",
		"My club",
		"Calendar",
		"Roster",
		"Staff",
		"Market",
		"Finances",
		"Competition",
		"Ranking",
		"Champions",
		"Database",
		"Your track record",
		"Training",
		"News",
		"History",
		"Settings",
		"Main menu",
	],
};

/** Opens the menu with one saved career and «Continuar» into it. */
async function openCareer(locale = "es-ES", apis = careers.apis()) {
	const router = createAppRouter();
	const { client: cache } = await renderWithCore(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={router} />
		</AssetsProvider>,
		apis.core,
		locale,
		"fictional",
		apis.careers,
	);
	const user = userEvent.setup();
	const es = locale === "es-ES";
	await user.click(
		await within(
			await screen.findByRole("region", { name: es ? "Carrera" : "Career" }),
		).findByRole("button", { name: es ? "Continuar" : "Continue" }),
	);
	const sidebar = await screen.findByRole("complementary", {
		name: es ? "Barra lateral" : "Sidebar",
	});
	const session = router.state.location.search.session as number;
	return { user, router, sidebar: within(sidebar), session, cache, ...apis };
}

/** What the career's session answers to `kind`, straight from the core. */
async function ask(
	core: ReturnType<typeof careers.apis>["core"],
	sessionId: number,
	kind: string,
	params: object = {},
) {
	const result: { ok: boolean; view?: unknown } = await core.query({
		v: CONTRACT_VERSION,
		kind,
		sessionId,
		params,
	} as never);
	if (!result.ok) throw new Error(kind);
	return result.view as never;
}

test.each([
	["es-ES", sections.es, "Próximamente"],
	["en-US", sections.en, "Coming soon"],
] as const)(
	"M3: the career's sections in %s, those without a screen coming soon",
	async (locale, names, soon) => {
		careers.create({ name: "Forge 2026" });
		const { sidebar } = await openCareer(locale);
		await sidebar.findByRole("button", { name: names[2] as string });
		const buttons = sidebar.getAllByRole("button");
		// The club, collapse button, «Continuar» and «Un día» head the sidebar; the sections follow.
		expect(buttons[2]?.textContent).toBe(
			locale === "es-ES" ? "Continuar" : "Continue",
		);
		expect(buttons.slice(4).map((b) => b.getAttribute("aria-label"))).toEqual(
			names,
		);
		const disabled = buttons
			.filter((b) => b.getAttribute("aria-disabled") === "true")
			.map((b) => b.getAttribute("aria-label"));
		expect(disabled).toEqual([names[13]]);
		for (const name of disabled)
			expect(
				sidebar.getByRole("button", {
					name: name as string,
					description: soon,
				}),
			).toBeTruthy();
		expect(
			sidebar
				.getByRole("button", { name: names[0] as string })
				.getAttribute("aria-current"),
		).toBe("page");
		// The sidebar's «Menú principal» is the only one: the title bar has none.
		expect(
			screen.getAllByRole("button", { name: names[17] as string }),
		).toHaveLength(1);
	},
);

test("#1038: the career's Inicio keeps the house and Menú principal has its own icon", async () => {
	careers.create({ name: "Forge 2026" });
	const { sidebar } = await openCareer();
	const icon = (name: string) =>
		sidebar.getByRole("button", { name }).querySelector("svg");
	expect(icon("Inicio")?.classList.contains("lucide-house")).toBe(true);
	expect(icon("Menú principal")?.classList.contains("lucide-house")).toBe(
		false,
	);
	expect(
		icon("Menú principal")?.classList.contains("lucide-panels-top-left"),
	).toBe(true);
});

test("My club opens the team directly and returns to the previous section", async () => {
	careers.create({ name: "Forge 2026" });
	const { user, sidebar, router } = await openCareer();
	await user.click(sidebar.getByRole("button", { name: "Calendario" }));
	const club = sidebar.getByRole("button", { name: "Mi club" });
	await user.click(club);
	await screen.findByRole("radio", { name: "Historial" });
	expect(router.state.location.pathname).toBe("/carrera/equipo/forge");
	expect(club.getAttribute("aria-current")).toBe("page");
	// Its icon is the club's own crest, the one of the header.
	const crest = sidebar.getByRole("button", { name: "Forge" });
	expect(club.querySelector("svg path")?.getAttribute("d")).toBe(
		crest.querySelector("svg path")?.getAttribute("d"),
	);
	expect(
		sidebar
			.getByRole("button", { name: "Competición" })
			.hasAttribute("aria-current"),
	).toBe(false);
	await user.click(screen.getByRole("button", { name: "Volver" }));
	await screen.findByRole("heading", { name: "Calendario", level: 1 });
	await user.click(sidebar.getByRole("button", { name: "Forge" }));
	await screen.findByRole("radio", { name: "Historial" });
	expect(router.state.location.pathname).toBe("/carrera/equipo/forge");
});

test("M3: Calendario and Competición open their screens inside the career", async () => {
	careers.create({ name: "Forge 2026" });
	const { user, sidebar, router, session } = await openCareer();
	await user.click(sidebar.getByRole("button", { name: "Calendario" }));
	await screen.findByRole("heading", { name: "Calendario", level: 1 });
	expect(router.state.location.pathname).toBe("/carrera/calendario");
	expect(router.state.location.search.session).toBe(session);
	expect(
		sidebar
			.getByRole("button", { name: "Calendario" })
			.getAttribute("aria-current"),
	).toBe("page");

	await user.click(sidebar.getByRole("button", { name: "Competición" }));
	await screen.findByRole("heading", { name: "Competición", level: 1 });
	expect(router.state.location.search.session).toBe(session);
	await user.click(sidebar.getByRole("button", { name: "Inicio" }));
	await screen.findByRole("heading", { name: "Inicio", level: 1 });
});

test("M3: Ajustes comes back to the same career screen with Volver", async () => {
	careers.create({ name: "Forge 2026" });
	const { user, sidebar, router, session } = await openCareer();
	await user.click(sidebar.getByRole("button", { name: "Calendario" }));
	await screen.findByRole("heading", { name: "Calendario", level: 1 });
	await user.click(sidebar.getByRole("button", { name: "Ajustes" }));
	await screen.findByRole("heading", { name: "Ajustes", level: 1 });
	expect(screen.queryByRole("complementary")).toBeNull();
	await user.click(screen.getByRole("button", { name: "Volver" }));
	await screen.findByRole("heading", { name: "Calendario", level: 1 });
	expect(router.state.location.search.session).toBe(session);
});

test("M4: the header shows the team's crest and name and the career's date", async () => {
	careers.create({ name: "Forge 2026" });
	const { sidebar, core, session } = await openCareer();
	const { year, today } = await ask(core, session, "season.overview");
	const { teams } = await ask(core, session, "content.database");
	const forge = (teams as { id: string; name: string }[]).find(
		({ id }) => id === "forge",
	);
	const iso = new Date(Date.UTC(year, 0, 1 + today)).toISOString().slice(0, 10);
	const date = await sidebar.findByText(
		new Intl.DateTimeFormat("es-ES", {
			day: "numeric",
			month: "short",
			year: "numeric",
			timeZone: "UTC",
		}).format(new Date(iso)),
	);
	expect(date.closest("time")?.getAttribute("datetime")).toBe(iso);
	expect(sidebar.getByText(forge?.name as string)).toBeTruthy();
	expect(sidebar.queryByText("Bruma")).toBeNull();
});

test("M4: collapsed, only the crest shows and its tooltip names the team; Alt+B and the choice persist", async () => {
	careers.create({ name: "Forge 2026" });
	const { user, sidebar, core, session } = await openCareer();
	const { teams } = await ask(core, session, "content.database");
	const name = (teams as { id: string; name: string }[]).find(
		({ id }) => id === "forge",
	)?.name as string;
	await sidebar.findByText(name);
	await user.click(sidebar.getByRole("button", { name: "Contraer" }));
	expect(sidebar.queryByText(name)).toBeNull();
	expect(sidebar.queryByText("Calendario")).toBeNull();
	expect(sidebar.getByRole("button", { name: "Calendario" })).toBeTruthy();
	expect(
		sidebar.getByRole("button", { name }).getAttribute("data-tooltip"),
	).toBe(name);
	const expand = sidebar.getByRole("button", { name: "Expandir" });
	expect(expand.getAttribute("aria-expanded")).toBe("false");

	// Ajustes and back keep the sidebar collapsed.
	await user.click(sidebar.getByRole("button", { name: "Ajustes" }));
	await user.click(await screen.findByRole("button", { name: "Volver" }));
	const again = within(await screen.findByRole("complementary"));
	expect(again.getByRole("button", { name: "Expandir" })).toBeTruthy();

	fireEvent.keyDown(window, { key: "b", altKey: true });
	expect(await again.findByText(name)).toBeTruthy();
	expect(again.getByRole("button", { name: "Contraer" })).toBeTruthy();
});

test("M5: Menú principal ends the session, so the career can be deleted, and Continuar reopens it where it was", async () => {
	careers.create({ name: "Forge 2026" });
	const apis = careers.apis();
	const { user, sidebar, session, core, router, cache } = await openCareer(
		"es-ES",
		apis,
	);
	const before = await ask(core, session, "season.overview");
	const sessionKeys = [
		["career", session],
		["careerPlaying", session],
		["careerPending", session],
		["careerBoard", session],
		["competition", "seenDraws", session],
	];
	const otherDraws = ["competition", "seenDraws", session + 1];
	cache.setQueryData(otherDraws, new Set(["draw"]));
	for (const key of sessionKeys) expect(cache.getQueryState(key)).toBeDefined();
	await user.click(sidebar.getByRole("button", { name: "Menú principal" }));
	await screen.findByRole("navigation", { name: "Menú principal" });
	expect(core.end).toHaveBeenCalledExactlyOnceWith(session);
	expect(screen.queryByRole("complementary")).toBeNull();
	await waitFor(() =>
		expect(cache.getQueryState(["career", session])).toBeUndefined(),
	);
	expect(sessionKeys.filter((key) => cache.getQueryState(key))).toEqual([]);
	expect(cache.getQueryData(otherDraws)).toEqual(new Set(["draw"]));

	const tile = within(await screen.findByRole("region", { name: "Carrera" }));
	await user.click(await tile.findByRole("button", { name: "Continuar" }));
	await screen.findByRole("complementary", { name: "Barra lateral" });
	const sessionId = router.state.location.search.session as number;
	expect(sessionId).not.toBe(session);
	expect(await ask(core, sessionId, "season.overview")).toEqual(before);

	// Leaving again closes the file: Cargar can delete it (no career-busy).
	await user.click(
		within(screen.getByRole("complementary")).getByRole("button", {
			name: "Menú principal",
		}),
	);
	await user.click(
		await within(
			await screen.findByRole("region", { name: "Carrera" }),
		).findByRole("button", { name: "Cargar" }),
	);
	const row = await screen.findByRole("listitem", { name: "Forge 2026" });
	await user.click(within(row).getByRole("button", { name: "Borrar" }));
	await user.click(
		within(await screen.findByRole("alertdialog")).getByRole("button", {
			name: "Borrar",
		}),
	);
	await screen.findByText("No hay carreras guardadas.");
});

test("K1: Competición and its screens read the career's season, never the exhibition's", async () => {
	careers.create({ name: "Forge 2026" });
	const { user, sidebar, core, router, session } = await openCareer();
	await user.click(sidebar.getByRole("button", { name: "Competición" }));
	await screen.findByRole("heading", { name: "Competición", level: 1 });
	const { competitions } = await ask(core, session, "season.overview");
	const [first] = competitions as { id: string }[];
	const list = await screen.findAllByRole("listitem");
	expect(list.length).toBe((competitions as unknown[]).length);
	// The career advances with «Continuar» (P2): no play or restart controls.
	expect(screen.queryByRole("button", { name: /Jugar|Reiniciar/ })).toBeNull();
	const { year } = await ask(core, session, "season.overview");
	expect(screen.getByText(`Temporada ${year}`)).toBeTruthy();
	expect(screen.queryByText(/exhibición/)).toBeNull();

	await user.click(
		within(list[0] as HTMLElement).getAllByRole("button")[0] as HTMLElement,
	);
	await screen.findByRole("button", { name: "Volver a Competición" });
	expect(router.state.location.pathname).toBe(
		`/carrera/competicion/${first?.id}`,
	);
	expect(router.state.location.search.session).toBe(session);
	await user.click(
		screen.getByRole("button", { name: "Volver a Competición" }),
	);
	await screen.findByRole("heading", { name: "Competición", level: 1 });

	await user.click(sidebar.getByRole("button", { name: "Calendario" }));
	await screen.findByRole("heading", { name: "Calendario", level: 1 });
	expect(core.open.mock.calls.map(([module]) => module)).toEqual(["career"]);
});

test("K1: an AI series of the career that cannot be replayed says so in text", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	const apis = careers.apis();
	// An AI series played before this version of the game (plan 13, D4).
	const game = client(apis.host);
	game.send("career.load", { id: id as string });
	restUntilSeries(game);
	const { day } = game.query("season.overview", {}) as { day: number };
	// Forge's series opens the day (#1035): the coach plays it, then the rest.
	const pending = game
		.send("season.playDay", { day })
		.find(({ type }) => type === "competition.seriesPending");
	game.send("season.simulateSeries", { series: pending?.series });
	game.send("season.playDay", { day });
	const schedule = game.query("competition.schedule", {}) as unknown as {
		id: string;
		status: string;
		teams: string[];
	}[];
	const series = schedule.find(
		({ status, teams }) => status === "played" && !teams.includes("forge"),
	)?.id as string;
	const query = apis.core.query;
	apis.core.query = (async (request: { kind: string }) =>
		request.kind === "season.matchView"
			? {
					ok: false,
					error: { code: "replay-unavailable", params: { series } },
				}
			: query(request as never)) as typeof query;

	const { router, session } = await openCareer("es-ES", apis);
	await router.navigate({
		to: "/carrera/serie/$series",
		params: { series },
		search: { session },
	});
	expect(
		await screen.findByText(
			"La repetición de esta serie no está disponible porque se jugó con otra versión del juego. Su resultado y sus estadísticas se conservan.",
		),
	).toBeTruthy();
	expect(screen.getByRole("complementary")).toBeTruthy();
});

/** Classes that would inset an entry from the sidebar's edges or from its neighbours. */
const inset = /(^|\s)(-?[pm][xytblr]?|gap|space-[xy])-/;

test("#1492: every sidebar entry fills the sidebar edge to edge, with no gap above or below", async () => {
	careers.create({ name: "Forge 2026" });
	const { sidebar } = await openCareer();
	const names = [
		"Inicio",
		"Competición",
		"Ranking",
		"Mercado",
		"Finanzas",
		"Ajustes",
		"Menú principal",
	];
	for (const expanded of [true, false]) {
		if (!expanded)
			await userEvent.click(
				sidebar.getByRole("button", { name: /Contraer|Plegar|Collapse/ }),
			);
		const aside = screen.getByRole("complementary", { name: "Barra lateral" });
		for (const name of names) {
			const entry = sidebar.getByRole("button", { name });
			expect(entry.className).toMatch(/(^|\s)w-full(\s|$)/);
			expect(entry.className).not.toMatch(/(^|\s)rounded/);
			for (
				let node = entry.parentElement;
				node && node !== aside;
				node = node.parentElement
			) {
				if (node.tagName === "NAV") continue;
				expect(node.className, `${name} container`).not.toMatch(inset);
			}
		}
	}
});

test("T1–T4: Roster follows the club and returns focus after opening a card", async () => {
	careers.create({ name: "Forge" });
	const { user, sidebar, router, cache, session } = await openCareer("en-US");
	const button = sidebar.getByRole("button", { name: "Roster" });
	await user.click(button);
	const table = within(await screen.findByRole("table", { name: "Roster" }));
	expect(router.state.location.pathname).toBe("/carrera/plantilla");
	expect(button.getAttribute("aria-current")).toBe("page");
	const rows = table.getAllByRole("row").slice(1);
	expect(
		rows.map((row) => within(row).getAllByRole("cell")[1]?.textContent),
	).toEqual(["Top", "Jungle", "Mid", "ADC", "Support"]);
	expect(table.getByRole("columnheader", { name: "Age" })).toBeTruthy();
	const first = rows[0] as HTMLElement;
	first.focus();
	await user.keyboard("{Enter}");
	await screen.findByRole("dialog", { name: "Player card: Emberjaw" });
	await user.keyboard("{Escape}");
	await waitFor(() => expect(document.activeElement).toBe(first));
	await user.click(rows[1] as HTMLElement);
	await screen.findByRole("dialog", { name: /^Player card: / });
	await user.keyboard("{Escape}");
	await waitFor(() => expect(document.activeElement).toBe(rows[1]));
	const club = (team: string | null) =>
		cache.setQueryData(
			["core", session, "career.overview", {}],
			(previous: object | undefined) => ({ ...previous, team }),
		);
	club("shoal");
	await screen.findByText("Brinejack");
	expect(screen.queryByText("Emberjaw")).toBeNull();
	club(null);
	await screen.findByText("You have no team");
	expect(screen.queryByRole("table")).toBeNull();
});

test("T2/T5: Plantilla puts seven subs after the starters, even without a photo, age or games", async () => {
	careers.create({ name: "Forge" });
	const { user, sidebar, cache, session } = await openCareer();
	await user.click(sidebar.getByRole("button", { name: "Plantilla" }));
	const table = within(await screen.findByRole("table", { name: "Plantilla" }));
	expect(table.getByRole("columnheader", { name: "Edad" })).toBeTruthy();
	// Like paiN Gaming, a club can field a player listed as a sub.
	cache.setQueriesData<ContentDatabase>(
		{ queryKey: ["core", session, "content.database"] },
		(data) =>
			data && {
				...data,
				players: [
					...data.players
						.filter((p) => p.team !== "forge")
						.slice(0, 7)
						.map((p, i) => ({
							...p,
							team: "forge",
							sub: true,
							handle: `Bench${i}`,
							birthDate: undefined,
						})),
					...data.players
						.filter((p) => p.team === "forge")
						.map((p) => ({ ...p, sub: true }))
						.reverse(),
				],
			},
	);
	await table.findByText("Bench6");
	const rows = table.getAllByRole("row").slice(1);
	expect(rows).toHaveLength(12);
	expect(rows[0]?.textContent).toContain("Emberjaw");
	expect(table.getAllByLabelText("Suplente")).toHaveLength(7);
	for (const row of rows.slice(5)) {
		expect(within(row).getByLabelText("Suplente")).toBeTruthy();
		expect(within(row).getByLabelText("Edad desconocida")).toBeTruthy();
		expect(
			within(row).getByRole("img", { name: /^Retrato de Bench/ }),
		).toBeTruthy();
		expect(within(row).getByText("0")).toBeTruthy();
		expect(
			within(row)
				.getAllByRole("cell")
				.slice(-2)
				.map((cell) => cell.textContent),
		).toEqual(["—", "–"]);
	}
});
