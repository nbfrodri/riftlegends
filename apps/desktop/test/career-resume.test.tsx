import type { DraftView } from "@rift-legends/contracts";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import {
	markSeries,
	type SeriesMark,
} from "../src/renderer/careers/series-mark";
import { createAppRouter } from "../src/renderer/router";
import { careersCore } from "./careers-core";
import { fakeAssets } from "./fake-assets";
import { quickOdds } from "./quick-odds";
import { renderWithCore } from "./season-core";
import { withView } from "./with-view";

// #2239, with the real core: Ajustes and back, and the main menu and
// «Continuar», find the user's series at the same step; the sidebar is free
// once the series is decided.

vi.setConfig({ testTimeout: 60_000 });
beforeEach(quickOdds);
afterEach(cleanup);
beforeEach(() => localStorage.clear());

const careers = careersCore();
const user = userEvent.setup();
type Apis = ReturnType<typeof careers.apis>;

const heading = (name: string) =>
	screen.findByRole("heading", { level: 1, name }, { timeout: 20_000 });
const button = (name: string) =>
	screen.findByRole("button", { name }, { timeout: 20_000 });
const press = async (name: string) => user.click(await button(name));
const inSidebar = (name: string) =>
	within(screen.getByRole("complementary")).getByRole("button", { name });
const off = (element: HTMLElement) =>
	element.getAttribute("aria-disabled") === "true";
const clock = () =>
	screen.findByRole("timer", { name: "Reloj de partida" }, { timeout: 20_000 });

/** «Continuar» in the main menu, which opens the only career. */
const reopen = async () =>
	user.click(
		await within(
			await screen.findByRole("region", { name: "Carrera" }),
		).findByRole("button", { name: "Continuar" }),
	);

/** A career saved in its series where `stop` says, opened from the menu. */
async function open(
	bestOf: number,
	stop: (view: DraftView) => boolean,
	change: (apis: Apis) => void = () => {},
) {
	const [id = ""] = careers.create({ name: "Forge" });
	careers.playSeriesTo(id, bestOf, stop);
	careers.backup(id, "safety", "2026-01-08", "2026-01-08T10:00:00Z");
	const apis = careers.apis();
	change(apis);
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
	await reopen();
	return { ...apis, router, id };
}

/** Ajustes and «Volver», which never ask. */
async function throughSettings() {
	await user.click(inSidebar("Ajustes"));
	expect(screen.queryByRole("alertdialog")).toBeNull();
	await press("Volver");
}

/** «Menú principal», the question about `place`, and the career again. */
async function throughMenu(place: string) {
	await user.click(inSidebar("Menú principal"));
	const dialog = await screen.findByRole("alertdialog", {
		name: "¿Salir al menú principal?",
		description: `Tu serie está guardada. Seguirás en ${place}.`,
	});
	await user.click(
		within(dialog).getByRole("button", { name: "Salir al menú" }),
	);
	await reopen();
}

const collapsed = () =>
	waitFor(() => inSidebar("Expandir"), { timeout: 20_000 });
const expanded = () =>
	waitFor(() => inSidebar("Contraer"), { timeout: 20_000 });
const preference = "riftlegends.sidebar.expanded";

test("the sidebar collapses for the series, keeps what the user does by hand and goes back on leaving", async () => {
	await open(1, ({ phase }) => phase === "result");
	await heading("Plan de partida");
	const toggle = await collapsed();
	// Collapsed, its places keep their names and why they are off.
	expect(off(inSidebar("Calendario"))).toBe(true);
	await user.click(toggle);
	expect(await expanded()).toBe(toggle);
	expect(document.activeElement).toBe(toggle);
	await throughSettings();
	await expanded();
	await throughMenu("el plan de partida del mapa 1");
	await heading("Plan de partida");
	await expanded();
	await user.keyboard("{Alt>}b{/Alt}");
	await collapsed();

	await press("Jugar");
	await press("Saltar al final");
	await press("Ver resultado");
	await button("Volver a Inicio");
	await collapsed();
	await waitFor(() => expect(off(inSidebar("Calendario"))).toBe(false));
	expect(inSidebar("Calendario").getAttribute("data-tooltip")).toBe(
		"Calendario",
	);
	expect(localStorage.getItem(preference)).toBeNull();
	await user.click(inSidebar("Calendario"));
	await heading("Calendario");
	await expanded();
	expect(localStorage.getItem(preference)).toBeNull();
});

test("a played series collapses the sidebar too, and each one anew", async () => {
	const { router } = await open(1, ({ phase }) => phase === "result");
	await press("Jugar");
	await press("Saltar al final");
	await press("Ver resultado");
	await press("Volver a Inicio");
	await expanded();
	const visit = async (series: string) => {
		await router.navigate({ to: "/carrera/serie/$series", params: { series } });
		await collapsed();
	};
	await visit("one");
	await user.click(inSidebar("Expandir"));
	await expanded();
	await visit("two");
	await user.click(inSidebar("Inicio"));
	await expanded();
	await visit("one");

	// Who keeps it collapsed finds it so before, during and after.
	await user.click(inSidebar("Inicio"));
	await user.click(await expanded());
	await visit("two");
	await user.click(inSidebar("Inicio"));
	await heading("Inicio");
	expect(localStorage.getItem(preference)).toBe("false");
	await user.click(await collapsed());
	expect(localStorage.getItem(preference)).toBe("true");
});

test.each([
	["side", "Lado y orden", "la elección de lado y orden del mapa 1"],
	["ban", "Draft", "el draft del mapa 1"],
	["roles", "Roles", "el reparto de roles del mapa 1"],
	[null, "Plan de partida", "el plan de partida del mapa 1"],
])(
	"at %s, Ajustes and the menu come back to it: «%s»",
	async (action, title, place) => {
		await open(1, ({ phase, turn }) =>
			action === null
				? phase === "result"
				: turn?.team === "forge" && turn.action === action,
		);
		await heading(title);
		expect(off(inSidebar("Calendario"))).toBe(true);
		await throughSettings();
		await heading(title);
		await throughMenu(place);
		await heading(title);
		expect(off(inSidebar("Calendario"))).toBe(true);
	},
);

test("the question starts on «Seguir jugando», and Escape or that button change nothing", async () => {
	const { core } = await open(1, ({ phase }) => phase === "result");
	await heading("Plan de partida");
	const ended = core.end.mock.calls.length;
	const menu = inSidebar("Menú principal");
	for (const key of ["{Escape}", "{Enter}"]) {
		menu.focus();
		await user.keyboard("{Enter}");
		const cancel = await button("Seguir jugando");
		await waitFor(() => expect(document.activeElement).toBe(cancel));
		await user.keyboard(key);
		await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
		await waitFor(() => expect(document.activeElement).toBe(menu));
	}
	await heading("Plan de partida");
	expect(core.end.mock.calls).toHaveLength(ended);
});

test("a map being watched waits paused behind Ajustes, and the menu starts it again; so does its result", async () => {
	const { core } = await open(3, ({ phase }) => phase === "result");
	await press("Jugar");
	const shown = await clock();
	await waitFor(() => expect(shown.textContent).not.toBe("00:00"));
	const before = shown.textContent ?? "";
	await throughSettings();
	expect(((await clock()).textContent ?? "") >= before).toBe(true);
	await button("Reanudar");

	await throughMenu("el inicio del mapa 1");
	expect((await clock()).textContent?.startsWith("00:")).toBe(true);
	await button("Pausar");
	await press("Saltar al final");
	// Not decided yet: the end of this map frees nothing.
	expect(off(inSidebar("Calendario"))).toBe(true);
	await press("Ver resultado");

	await button("Siguiente mapa");
	await throughSettings();
	await button("Siguiente mapa");
	await throughMenu("el resultado del mapa 1");
	await press("Siguiente mapa");
	await heading("Lado y orden");
	const played = core.send.mock.calls.filter(([c]) => c.kind === "match.play");
	expect(played).toHaveLength(1);
});

test("left while the core plays the map, its replay is there on the way back", async () => {
	const { core } = await open(1, ({ phase }) => phase === "result");
	const send = core.send.getMockImplementation();
	if (!send) throw new Error("no send");
	let release = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	core.send.mockImplementation(async (command) => {
		if (command.kind === "match.play") await gate;
		return send(command);
	});
	await press("Jugar");
	await throughSettings();
	await heading("Plan de partida");
	await throughSettings();
	release();
	expect((await clock()).textContent?.startsWith("00:")).toBe(true);
	expect(
		core.send.mock.calls.filter(([c]) => c.kind === "match.play"),
	).toHaveLength(1);
});

test("the last map frees the sidebar at its end, not before, and also after the menu and Ajustes", async () => {
	const { router } = await open(1, ({ phase }) => phase === "result");
	await press("Jugar");
	await clock();
	expect(off(inSidebar("Calendario"))).toBe(true);
	await throughMenu("el inicio del mapa 1");
	await clock();
	expect(off(inSidebar("Calendario"))).toBe(true);
	await press("Saltar al final");
	await waitFor(() => expect(off(inSidebar("Calendario"))).toBe(false));
	await press("Ver resultado");
	await button("Volver a Inicio");
	await throughSettings();
	await button("Volver a Inicio");

	await waitFor(() => expect(off(inSidebar("Calendario"))).toBe(false));
	await user.click(inSidebar("Calendario"));
	await heading("Calendario");
	expect(router.state.location.pathname).toBe("/carrera/calendario");
	expect(screen.queryByRole("button", { name: "Volver a Inicio" })).toBeNull();
	// Closed for good: nothing to confirm, and the career opens on Inicio.
	await user.click(inSidebar("Menú principal"));
	expect(screen.queryByRole("alertdialog")).toBeNull();
	await reopen();
	await heading("Inicio");
});

test("decided, the main menu does not ask and the career comes back to the result", async () => {
	await open(1, ({ phase }) => phase === "result");
	await press("Jugar");
	await press("Saltar al final");
	await press("Ver resultado");
	await button("Volver a Inicio");
	await user.click(inSidebar("Menú principal"));
	expect(screen.queryByRole("alertdialog")).toBeNull();
	await reopen();
	await press("Volver a Inicio");
	await heading("Inicio");
});

const plan = ({ phase }: DraftView) => phase === "result";

/** The user's series, once played `by` a command, decides the league. */
function decides(
	apis: Apis,
	{
		by = "match.play",
		sacked = false,
	}: { by?: "match.play" | "season.simulateSeries"; sacked?: boolean } = {},
) {
	const over = () =>
		apis.core.send.mock.calls.some(([{ kind }]) => kind === by);
	const league = {
		id: "rift-league",
		kind: "placement",
		competition: "rift-league",
		target: "top4",
	} as const;
	withView(
		apis,
		"career.overview",
		(home) =>
			home && {
				...home,
				objectives: [
					over()
						? { ...league, status: "missed" as const, placement: 6 }
						: { ...league, status: "pending" as const },
				],
				...(sacked &&
					over() && { sacked: { season: 2026, reason: "grave" as const } }),
			},
	);
	if (by === "match.play") closesDay(apis, over);
}

/** Its last map also closes the day and gives a place at Worlds. */
function closesDay(apis: Apis, over: () => boolean) {
	withView(apis, "season.overview", (view) => ({
		...view,
		day: view.day === null ? null : view.day + (over() ? 9 : 0),
		competitions: [
			...view.competitions,
			{
				id: "worlds",
				status: "pending" as const,
				stages: [],
				draws: [],
				...(over() && {
					extraPlaces: {
						by: "msi",
						day: 0,
						leagues: [
							{
								league: "LCK",
								team: "forge",
								champion: true,
								places: 4,
								mine: true,
							},
						],
					},
				}),
			},
		],
	}));
}

const meeting = { name: "Reunión con la directiva" };
const place = { name: "La LCK gana una plaza para Worlds" };
const closeDialog = async (dialog: { name: string }) =>
	user.click(
		within(
			await screen.findByRole("dialog", dialog, { timeout: 20_000 }),
		).getByRole("button", { name: "Cerrar" }),
	);

test.each([
	["during the replay", false],
	["at the result", true],
])(
	"left %s of the deciding map, the meeting and the place come once after it",
	async (_when, atResult) => {
		await open(1, plan, (apis) => decides(apis));
		await press("Jugar");
		await clock();
		if (atResult) {
			await press("Saltar al final");
			await press("Ver resultado");
			await button("Volver a Inicio");
			await user.click(inSidebar("Menú principal"));
			await reopen();
		} else {
			await throughMenu("el inicio del mapa 1");
			await clock();
			expect(screen.queryByRole("dialog")).toBeNull();
			await press("Saltar al final");
			await press("Ver resultado");
		}
		await press("Volver a Inicio");
		await closeDialog(meeting);
		await closeDialog(place);
		await heading("Inicio");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

		await user.click(inSidebar("Menú principal"));
		await reopen();
		await heading("Inicio");
		expect(screen.queryByRole("dialog")).toBeNull();
	},
);

test("nothing around the replay tells how it ends, and a sacking is said after it", async () => {
	let mail = 0;
	const { core } = await open(1, plan, (apis) => {
		decides(apis, { sacked: true });
		withView(apis, "career.waitingMail", () => Array(mail).fill({}) as never);
	});
	await heading("Plan de partida");
	await user.click(await collapsed());
	const sidebar = () => screen.getByRole("complementary").textContent;
	const before = sidebar();
	expect(before).toContain("Forge");
	mail = 3;
	const asked = () =>
		core.query.mock.calls.filter(([{ kind }]) => kind === "career.overview")
			.length;
	const known = asked();
	await press("Jugar");
	await clock();
	await waitFor(() => expect(asked()).toBeGreaterThan(known));
	expect(sidebar()).toBe(before);
	await throughMenu("el inicio del mapa 1");
	await clock();
	expect(sidebar()).toBe(before);
	mail = 0;
	await press("Saltar al final");
	await waitFor(() => expect(sidebar()).toContain("Sin equipo"));
	await press("Ver resultado");
	await press("Volver a Inicio");
	expect(
		within(
			await screen.findByRole("dialog", meeting, { timeout: 20_000 }),
		).getByText("La directiva te despide."),
	).toBeTruthy();
});

test("the section it was left for opens only that series' meetings, not the next one's", async () => {
	const { router } = await open(1, plan, (apis) =>
		decides(apis, { by: "season.simulateSeries" }),
	);
	await press("Jugar");
	await press("Saltar al final");
	await press("Ver resultado");
	await button("Volver a Inicio");
	await user.click(inSidebar("Calendario"));
	await heading("Calendario");
	const next = { name: /^Tu serie contra / };
	await waitFor(() => expect(off(inSidebar("Continuar"))).toBe(false));
	await user.click(inSidebar("Continuar"));
	const series = await screen.findByRole("dialog", next, { timeout: 30_000 });
	await user.click(
		within(series).getByRole("button", { name: "Que lo juegue el coach" }),
	);
	await button("Volver");
	await router.navigate({ to: "/carrera/calendario" });
	await heading("Calendario");
	await waitFor(() => expect(off(inSidebar("Continuar"))).toBe(false));
	expect(screen.queryByRole("dialog")).toBeNull();
	await user.click(inSidebar("Inicio"));
	await closeDialog(meeting);
});

test("a series whose draft cannot be read lets the user leave at once", async () => {
	await open(1, plan, ({ core }) => {
		const query = core.query.getMockImplementation();
		if (!query) throw new Error("no query");
		core.query.mockImplementation(async (request) =>
			request.kind === "draft.view"
				? ({ ok: false, error: { code: "internal-error" } } as never)
				: query(request),
		);
	});
	await screen.findByRole("alert", undefined, { timeout: 20_000 });
	await user.click(inSidebar("Menú principal"));
	expect(screen.queryByRole("alertdialog")).toBeNull();
	await screen.findByRole("region", { name: "Carrera" });
});

/** Watches the only map of the series and leaves for the main menu. */
async function leaveReplay() {
	const opened = await open(1, plan);
	await press("Jugar");
	await clock();
	await user.click(inSidebar("Menú principal"));
	await press("Salir al menú");
	await screen.findByRole("region", { name: "Carrera" });
	const key = "riftlegends.series.mark";
	const mark = () =>
		(
			JSON.parse(localStorage.getItem(key) ?? "{}") as Record<
				string,
				SeriesMark
			>
		)[opened.id];
	const left = mark();
	if (!left) throw new Error("no mark");
	return { ...opened, mark, left };
}

test.each<[string, (left: SeriesMark) => SeriesMark]>([
	["ahead of the career", (left) => ({ ...left, position: left.position + 1 })],
	["of another series", (left) => ({ ...left, series: "gone" })],
])(
	"a mark %s is dropped, and the career opens on Inicio",
	async (_, change) => {
		const { id, left, mark } = await leaveReplay();
		markSeries(id, change(left));
		await reopen();
		await heading("Inicio");
		expect(off(inSidebar("Calendario"))).toBe(false);
		expect(mark()).toBeUndefined();
	},
);

test("closed before the core answered, the map it had played is watched on the way back", async () => {
	const { id, left } = await leaveReplay();
	markSeries(id, { ...left, position: left.position - 1 });
	await reopen();
	await clock();
});

test("a copy put back drops the mark of the save it replaces", async () => {
	const { id, careers: library, mark } = await leaveReplay();
	expect(await library.restore(id, "safety")).toMatchObject({ ok: true });
	await reopen();
	await heading("Plan de partida");
	expect(mark()).toBeUndefined();
});

test("a career deleted takes its mark with it", async () => {
	const { mark } = await leaveReplay();
	await press("Cargar");
	await press("Borrar");
	const dialog = await screen.findByRole("alertdialog");
	await user.click(within(dialog).getByRole("button", { name: "Borrar" }));
	await waitFor(() => expect(mark()).toBeUndefined());
});
