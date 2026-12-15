import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { RouterProvider } from "@tanstack/react-router";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import { mySeries } from "../src/renderer/settings/my-series";
import { careersCore } from "./careers-core";
import { fakeAssets } from "./fake-assets";
import { renderWithCore } from "./season-core";

// Plan 14, #815, with the real core and a fictional career: Inicio shows the
// next series, the objectives, the latest series and the standings around the
// team (I2), and «Continuar» in the sidebar plays to the next stop (A1 to A4).

afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	mySeries.set("stop");
});

const careers = careersCore();

interface Overview {
	year: number;
	day: number | null;
	next: { series: string; day: number; opponent: string | null } | null;
}

/** Opens the menu with one saved career and «Continuar» into it. */
async function openCareer(locale = "es-ES", apis = careers.apis()) {
	const router = createAppRouter();
	await renderWithCore(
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
	const sidebar = within(
		await screen.findByRole("complementary", {
			name: es ? "Barra lateral" : "Sidebar",
		}),
	);
	// The season opens with the board's meeting (#817).
	await user.click(
		await sidebar.findByRole("button", { name: es ? "Continuar" : "Continue" }),
	);
	await user.click(
		within(
			await screen.findByRole("dialog", {
				name: es ? "Reunión con la directiva" : "Board meeting",
			}),
		).getByRole("button", { name: es ? "Cerrar" : "Close" }),
	);
	const session = router.state.location.search.session as number;
	const ask = async (kind: string, params: object = {}) => {
		const result: { ok: boolean; view?: unknown } = await apis.core.query({
			v: CONTRACT_VERSION,
			kind,
			sessionId: session,
			params,
		} as never);
		if (!result.ok) throw new Error(kind);
		return result.view as never;
	};
	const teamName = async (id: string) =>
		(
			(await ask("content.database")) as {
				teams: { id: string; name: string }[];
			}
		).teams.find((team) => team.id === id)?.name as string;
	return { user, router, sidebar, session, ask, teamName, ...apis };
}

/** Clicks «Continuar» and waits for the run to end. */
async function next(
	user: ReturnType<typeof userEvent.setup>,
	sidebar: ReturnType<typeof within>,
	name = "Continuar",
) {
	await user.click(await sidebar.findByRole("button", { name }));
	await waitFor(
		() =>
			expect(
				sidebar.queryByRole("button", { name: /^(Parar|Stop)$/ }),
			).toBeNull(),
		{ timeout: 60_000 },
	);
	// A board verdict stops it too (#817): its meeting is closed.
	const meeting = screen.queryByRole("dialog", {
		name: /^(Reunión con la directiva|Board meeting)$/,
	});
	if (meeting)
		await user.click(
			within(meeting).getByRole("button", { name: /^(Cerrar|Close)$/ }),
		);
}

test("I2: Inicio shows the next series, the objectives, no series yet and the standings around the team", async () => {
	careers.create({ name: "Forge 2026" });
	const { user, router, ask, teamName } = await openCareer();
	await screen.findByRole("heading", { name: "Inicio", level: 1 });
	const { next } = (await ask("career.overview")) as Overview;
	const rival = await teamName(next?.opponent as string);
	const forge = await teamName("forge");

	const upcoming = within(
		await screen.findByRole("region", { name: "Próxima serie" }),
	);
	const open = await upcoming.findByRole("button", {
		name: new RegExp(`${forge} contra ${rival}`),
	});
	const objectives = within(screen.getByRole("region", { name: "Objetivos" }));
	expect(objectives.getAllByRole("listitem").length).toBeGreaterThan(0);
	for (const item of objectives.getAllByRole("listitem"))
		expect(within(item).getByText("En curso")).toBeTruthy();
	// #1491: each objective carries the logo of its competition, decorative, or
	// the generic trophy.
	for (const item of objectives.getAllByRole("listitem"))
		expect(
			item.querySelector('span[aria-hidden="true"] [role="img"]'),
		).toBeTruthy();
	expect(
		within(screen.getByRole("region", { name: "Últimas series" })).getByText(
			"Aún no has jugado ninguna serie.",
		),
	).toBeTruthy();
	const standings = within(
		screen.getByRole("region", { name: /^Clasificación/ }),
	);
	expect(await standings.findByText(forge)).toBeTruthy();
	expect(standings.getAllByRole("row").length).toBeLessThanOrEqual(6);
	// #1491: the hover covers the whole row, and a click anywhere on it opens
	// the team.
	for (const row of standings.getAllByRole("row").slice(1)) {
		expect(row.className).toContain("hover:bg-surface");
		expect(row.className).toContain("relative");
		expect(within(row).getByRole("button").className).toContain(
			"after:inset-0",
		);
	}

	await user.click(open);
	expect(router.state.location.pathname).toBe(
		`/carrera/equipo/${next?.opponent}`,
	);
});

test("A1: Continuar plays to the user's series and waits for it, saying why", async () => {
	careers.create({ name: "Forge 2026" });
	const { user, sidebar, ask, teamName } = await openCareer();
	const { next: first } = (await ask("career.overview")) as Overview;
	const rival = await teamName(first?.opponent as string);
	await next(user, sidebar);
	const { day, next: waiting } = (await ask("career.overview")) as Overview;
	expect(waiting?.series).toBe(first?.series);
	expect(day).toBe(first?.day);
	// Its pre-series opens (#816); closed, Continuar says why the career waits.
	await user.click(
		within(await screen.findByRole("dialog")).getByRole("button", {
			name: "Cerrar",
		}),
	);
	expect(
		sidebar.getByRole("button", {
			name: "Continuar",
			description: `Tu serie contra ${rival} está pendiente.`,
		}),
	).toBeTruthy();
	expect(
		within(screen.getByRole("region", { name: "Próxima serie" })).getByText(
			"Hoy",
		),
	).toBeTruthy();

	// With «Simular» chosen now, the coach plays it and the career goes on (A3).
	act(() => mySeries.set("simulate"));
	await waitFor(() =>
		expect(
			sidebar
				.getByRole("button", { name: "Continuar" })
				.getAttribute("aria-describedby"),
		).toBeNull(),
	);
	await next(user, sidebar);
	const after = (await ask("career.overview")) as Overview;
	expect(after.next?.series).not.toBe(first?.series);
});

test("A2: while it plays the button says Parar and the date goes up; Parar stops it", async () => {
	mySeries.set("simulate");
	careers.create({ name: "Forge 2026" });
	const apis = careers.apis();
	const send = apis.core.send;
	// A slower core, so the run can be watched and stopped.
	apis.core.send = (async (command) => {
		await new Promise((resolve) => setTimeout(resolve, 15));
		return send(command);
	}) as typeof send;
	const { user, sidebar, ask } = await openCareer("es-ES", apis);
	const time = () =>
		screen.getByRole("complementary").querySelector("time")?.dateTime;
	const start = await sidebar.findByRole("button", { name: "Continuar" });
	const date = time();
	expect(date).toBeDefined();
	await user.click(start);
	const stop = await sidebar.findByRole("button", { name: "Parar" });
	await waitFor(
		() =>
			expect(sidebar.getByRole("time").getAttribute("datetime")).not.toBe(date),
		{ timeout: 20_000 },
	);
	await user.click(stop);
	await sidebar.findByRole("button", { name: "Continuar" });
	expect(((await ask("career.overview")) as Overview).day).not.toBeNull();
});

test("A3 and A4: with Simular it plays to the end; the final stop sums up the objectives, also after reopening, and Continuar opens the next year's preseason (#1429)", async () => {
	mySeries.set("simulate");
	// Six teams: a shorter season, in which Forge still plays more than five
	// series (#1429).
	careers.create({ name: "Forge 2026", league: 6 });
	const apis = careers.apis();
	const { user, sidebar, ask, router } = await openCareer("es-ES", apis);
	// A board verdict may stop it before the end (A1).
	for (let runs = 0; runs < 3; runs++) {
		if (((await ask("career.overview")) as Overview).day === null) break;
		await next(user, sidebar);
	}
	const { year, day } = (await ask("career.overview")) as Overview;
	expect(day).toBeNull();
	await screen.findByRole("heading", {
		name: `Temporada ${year} terminada`,
	});
	expect(screen.getByText(/^Objetivos cumplidos: \d de \d\.$/)).toBeTruthy();
	expect(
		sidebar
			.getByRole("button", { name: "Continuar" })
			.getAttribute("aria-disabled"),
	).not.toBe("true");
	for (const item of within(
		screen.getByRole("region", { name: "Objetivos" }),
	).getAllByRole("listitem"))
		expect(within(item).getByText(/^(Cumplido|No cumplido)$/)).toBeTruthy();

	// The latest series open their result (I2).
	const recent = within(screen.getByRole("region", { name: "Últimas series" }));
	const played = recent.getAllByRole("button");
	expect(played).toHaveLength(5);
	// #1491: no reserved scrollbar strip beside the rows, so the hover of a row
	// reaches the panel's edge.
	expect(recent.getByRole("list").className).not.toContain("scroll-edge");
	// #1169: each competition carries its league logo, decorative, or the
	// generic trophy; the row keeps its accessible name (the button's label).
	for (const row of played) {
		const logo = row.querySelector('span[aria-hidden="true"] [role="img"]');
		expect(logo, row.getAttribute("aria-label") ?? "").toBeTruthy();
		// #1491: the league logo sits in a slot as wide as the crest's, centred,
		// so both icons share one centre line whatever their own width.
		const slot = logo?.parentElement;
		expect(slot?.className).toContain("w-7");
		expect(slot?.className).toContain("justify-center");
	}
	await user.click(played[0] as HTMLElement);
	expect(router.state.location.pathname).toMatch(/^\/carrera\/serie\//);

	// Reopening a finished career leads to the same summary (A4).
	await user.click(sidebar.getByRole("button", { name: "Menú principal" }));
	await user.click(
		await within(
			await screen.findByRole("region", { name: "Carrera" }),
		).findByRole("button", { name: "Continuar" }),
	);
	await screen.findByRole("heading", { name: `Temporada ${year} terminada` });

	// «Continuar» opens the next year's preseason with the board's meeting (P3).
	const reopened = within(screen.getByRole("complementary"));
	await user.click(reopened.getByRole("button", { name: "Continuar" }));
	const meeting = await screen.findByRole("dialog", {
		name: "Reunión con la directiva",
	});
	expect(
		within(meeting).getByRole("heading", {
			name: `Objetivos de la temporada ${year + 1}`,
		}),
	).toBeTruthy();
	await user.click(within(meeting).getByRole("button", { name: "Cerrar" }));
	expect(
		screen.queryByRole("heading", { name: `Temporada ${year} terminada` }),
	).toBeNull();
	expect(
		await screen.findByText("Aún no has jugado ninguna serie."),
	).toBeTruthy();
});

test("a sacked manager has no club to continue with, and Continuar says why (#1429)", async () => {
	careers.create({ name: "Forge 2026" });
	const apis = careers.apis();
	// The board sacked the user at the end of a season (plan 14 §6, D8).
	const query = apis.core.query.getMockImplementation();
	if (!query) throw new Error("no query");
	apis.core.query.mockImplementation(async (request) => {
		const result = (await query(request)) as { ok: boolean; view?: unknown };
		if (request.kind !== "career.overview" || !result.ok || !result.view)
			return result as never;
		const sacked = { season: 2026, reason: "grave" };
		return { ...result, view: { ...result.view, sacked } } as never;
	});
	const router = createAppRouter();
	await renderWithCore(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={router} />
		</AssetsProvider>,
		apis.core,
		"es-ES",
		"fictional",
		apis.careers,
	);
	const user = userEvent.setup();
	await user.click(
		await within(
			await screen.findByRole("region", { name: "Carrera" }),
		).findByRole("button", { name: "Continuar" }),
	);
	const sidebar = within(
		await screen.findByRole("complementary", { name: "Barra lateral" }),
	);
	const button = await sidebar.findByRole("button", {
		name: "Continuar",
		description: "La directiva te ha despedido.",
	});
	expect(button.getAttribute("aria-disabled")).toBe("true");
	await user.click(button);
	expect(
		apis.core.send.mock.calls.filter(
			([command]) => command.kind === "career.nextSeason",
		),
	).toEqual([]);
});

test("the English home and Continue", async () => {
	careers.create({ name: "Forge 2026" });
	const { sidebar } = await openCareer("en-US");
	await screen.findByRole("heading", { name: "Home", level: 1 });
	for (const name of ["Next series", "Objectives", "Latest series"])
		expect(await screen.findByRole("region", { name })).toBeTruthy();
	expect(
		await screen.findByText("You have not played a series yet."),
	).toBeTruthy();
	expect(sidebar.getByRole("button", { name: "Continue" })).toBeTruthy();
});

test("One day plays only today's series: the career stops at the next day with series", async () => {
	mySeries.set("simulate");
	careers.create({ name: "Forge 2026" });
	const { user, sidebar, ask } = await openCareer();
	const date = () =>
		screen.getByRole("complementary").querySelector("time")?.dateTime;
	const today = ((await ask("career.overview")) as Overview).day as number;
	const dateBefore = date();
	await next(user, sidebar, "Un día");
	const tomorrow = ((await ask("career.overview")) as Overview).day as number;
	expect(tomorrow).toBeGreaterThan(today);
	expect(date()).not.toBe(dateBefore);
	// Today's series are played, nothing between and nothing after.
	const slots = (await ask("competition.schedule", {
		fromDay: today,
		toDay: tomorrow + 30,
	})) as { day: number; status: string }[];
	for (const { day, status } of slots) {
		if (day === today) expect(status).toBe("played");
		else expect(status).not.toBe("played");
		expect(day < tomorrow && day > today).toBe(false);
	}
	await next(user, sidebar, "Un día");
	expect(((await ask("career.overview")) as Overview).day).toBeGreaterThan(
		tomorrow,
	);
});

test("One day stops at the user's series like Continuar, and says why it is off", async () => {
	careers.create({ name: "Forge 2026" });
	const { user, sidebar, ask, teamName } = await openCareer();
	const { next: first } = (await ask("career.overview")) as Overview;
	const rival = await teamName(first?.opponent as string);
	const target = first?.day as number;
	// Day by day until the user's series is the day's: its pre-series opens.
	for (let guard = 0; guard < 120; guard++) {
		if (screen.queryByRole("dialog", { name: /^Tu serie contra / })) break;
		await next(user, sidebar, "Un día");
	}
	await screen.findByRole("dialog", { name: `Tu serie contra ${rival}` });
	expect(((await ask("career.overview")) as Overview).day).toBe(target);
	await user.click(
		within(await screen.findByRole("dialog")).getByRole("button", {
			name: "Cerrar",
		}),
	);
	const description = `Tu serie contra ${rival} está pendiente.`;
	// Like Continuar, it reopens the waiting series and says why.
	await user.click(
		sidebar.getByRole("button", { name: "Un día", description }),
	);
	expect(
		await screen.findByRole("dialog", { name: `Tu serie contra ${rival}` }),
	).toBeTruthy();
});

test("while a run plays, One day is off; the English name and the collapsed icon", async () => {
	mySeries.set("simulate");
	careers.create({ name: "Forge 2026" });
	const apis = careers.apis();
	const send = apis.core.send;
	apis.core.send = (async (command) => {
		await new Promise((resolve) => setTimeout(resolve, 15));
		return send(command);
	}) as typeof send;
	const { user, sidebar } = await openCareer("en-US", apis);
	const day = sidebar.getByRole("button", { name: "One day" });
	await user.click(sidebar.getByRole("button", { name: "Continue" }));
	await sidebar.findByRole("button", { name: "Stop" });
	expect(day.getAttribute("aria-disabled")).toBe("true");
	await user.click(sidebar.getByRole("button", { name: "Stop" }));
	await sidebar.findByRole("button", { name: "Continue" });
	await user.click(sidebar.getByRole("button", { name: "Collapse" }));
	const collapsed = sidebar.getByRole("button", { name: "One day" });
	expect(collapsed.textContent).toBe("");
	expect(collapsed.getAttribute("data-tooltip")).toBe("One day");
	await user.click(sidebar.getByRole("button", { name: "Expand" }));
});

test("collapsed, Continuar keeps its name in an icon button", async () => {
	careers.create({ name: "Forge 2026" });
	const { user, sidebar } = await openCareer();
	await user.click(sidebar.getByRole("button", { name: "Contraer" }));
	const button = sidebar.getByRole("button", { name: "Continuar" });
	expect(button.textContent).toBe("");
	expect(button.getAttribute("data-tooltip")).toBe("Continuar");
});

test("#1491: each objective shows the logo of its competition", async () => {
	careers.create({ name: "Forge 2026" });
	const assets = fakeAssets();
	const url = "rift-asset://leagues/leagues/logo.png";
	assets.api.leagueLogos.mockResolvedValue(
		new Proxy(
			{},
			{
				get: () => url,
				getOwnPropertyDescriptor: () => ({
					value: url,
					enumerable: true,
					configurable: true,
				}),
			},
		),
	);
	const apis = careers.apis();
	const router = createAppRouter();
	await renderWithCore(
		<AssetsProvider api={assets.api}>
			<RouterProvider router={router} />
		</AssetsProvider>,
		apis.core,
		"en-US",
		"fictional",
		apis.careers,
	);
	const user = userEvent.setup();
	await user.click(
		await within(
			await screen.findByRole("region", { name: "Career" }),
		).findByRole("button", { name: "Continue" }),
	);
	const objectives = within(
		await screen.findByRole("region", { name: "Objectives" }),
	);
	for (const item of objectives.getAllByRole("listitem")) {
		const logo = item.querySelector('span[aria-hidden="true"] img');
		expect(logo?.getAttribute("src")).toBe(url);
	}
});
