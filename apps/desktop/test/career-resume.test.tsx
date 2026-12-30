import type { DraftView } from "@rift-legends/contracts";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import { careersCore } from "./careers-core";
import { fakeAssets } from "./fake-assets";
import { quickOdds } from "./quick-odds";
import { renderWithCore } from "./season-core";

// #2239, with the real core: Ajustes and back, and the main menu and
// «Continuar», find the user's series at the same step; the sidebar is free
// once the series is decided.

vi.setConfig({ testTimeout: 60_000 });
beforeEach(quickOdds);
afterEach(cleanup);
beforeEach(() => localStorage.clear());

const careers = careersCore();
const user = userEvent.setup();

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
async function open(bestOf: number, stop: (view: DraftView) => boolean) {
	const [id = ""] = careers.create({ name: "Forge" });
	careers.playSeriesTo(id, bestOf, stop);
	const apis = careers.apis();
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
	return { ...apis, router };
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

test("decided, the main menu does not ask and the career opens on Inicio", async () => {
	await open(1, ({ phase }) => phase === "result");
	await press("Jugar");
	await press("Saltar al final");
	await press("Ver resultado");
	await button("Volver a Inicio");
	await user.click(inSidebar("Menú principal"));
	expect(screen.queryByRole("alertdialog")).toBeNull();
	await reopen();
	await heading("Inicio");
});
