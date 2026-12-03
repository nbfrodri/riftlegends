import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import type { CareersApi } from "../src/shared/bridge";
import { careersCore } from "./careers-core";
import { fakeAssets } from "./fake-assets";
import { renderWithCore } from "./season-core";

// Plan 28, #807: the «Cargar» screen (L2, L3 and B6), with real career files.

afterEach(cleanup);

const careers = careersCore();

async function openLoad({
	locale = "es-ES",
	apis = careers.apis(),
	library = apis.careers as CareersApi,
} = {}) {
	const router = createAppRouter("/cargar");
	await renderWithCore(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={router} />
		</AssetsProvider>,
		apis.core,
		locale,
		"fictional",
		library,
	);
	return { user: userEvent.setup(), router, ...apis };
}

const row = (name: string) => screen.findByRole("listitem", { name });
const rowNames = () =>
	screen
		.getAllByRole("listitem")
		.map((item) => item.getAttribute("aria-label") ?? item.textContent);

test("L2: a row per career, the last opened first, with its team, dates, size and ironman", async () => {
	const [forge, shoal] = careers.create(
		{ name: "Forge 2026" },
		{ name: "Shoal de hierro", ironman: true, team: "shoal" },
	);
	careers.opened(forge as string, "2026-11-30T12:00:00.000Z");
	careers.opened(shoal as string, "2026-12-01T12:00:00.000Z");
	await openLoad();
	await screen.findByRole("heading", { name: "Cargar carrera", level: 1 });
	const iron = await row("Shoal de hierro");
	expect(rowNames()).toEqual(["Shoal de hierro", "Forge 2026"]);
	expect(await within(iron).findByText("Shoal")).toBeTruthy();
	expect(within(iron).getByText("Ironman")).toBeTruthy();
	expect(within(iron).getByText(/^1 dic 2026/)).toBeTruthy();
	expect(within(iron).getByText(/^\d+(,\d)? MB$/)).toBeTruthy();
	expect(within(iron).getByText("Fecha del juego")).toBeTruthy();
	expect(iron.querySelector("svg")).not.toBeNull();
	const plain = await row("Forge 2026");
	expect(await within(plain).findByText("Forge")).toBeTruthy();
	expect(within(plain).queryByText("Ironman")).toBeNull();
	expect(
		within(plain)
			.getAllByRole("button")
			.map((button) => button.textContent),
	).toEqual(["Abrir", "Borrar"]);
});

test("L2: the screen speaks English too", async () => {
	careers.create({ name: "Forge 2026", ironman: true });
	await openLoad({ locale: "en-US" });
	await screen.findByRole("heading", { name: "Load career", level: 1 });
	const forge = await row("Forge 2026");
	expect(within(forge).getByText("Game date")).toBeTruthy();
	expect(within(forge).getByText("Last opened")).toBeTruthy();
	expect(within(forge).getByText("Size")).toBeTruthy();
	expect(within(forge).getByRole("button", { name: "Open" })).toBeTruthy();
	expect(within(forge).getByRole("button", { name: "Delete" })).toBeTruthy();
});

test("L2: a career of a newer version cannot be opened and the tooltip says why", async () => {
	const [id] = careers.create({ name: "Futura" });
	careers.tooNew(id as string);
	const { user, core } = await openLoad();
	const open = within(await row("Futura")).getByRole("button", {
		name: "Abrir",
	});
	const reason =
		"Esta carrera es de una versión más nueva del juego. Actualiza el juego para abrirla.";
	expect(open.getAttribute("aria-disabled")).toBe("true");
	// The tooltip is visual only: the screen reader hears the reason too.
	expect(open.getAttribute("aria-description")).toBe(reason);
	await user.hover(open);
	expect((await screen.findByRole("tooltip")).textContent).toBe(reason);
	await user.click(open);
	expect(core.send).not.toHaveBeenCalled();
});

test("L2: a damaged file says it cannot be opened and can still be deleted", async () => {
	careers.damaged("roto");
	await openLoad();
	const damaged = await row("Carrera dañada");
	expect(within(damaged).getByText("No se puede abrir")).toBeTruthy();
	expect(
		within(damaged)
			.getAllByRole("button")
			.map((button) => button.textContent),
	).toEqual(["Borrar"]);
});

test("L3: Abrir loads the career and goes to its home", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	const { user, core, router } = await openLoad();
	await user.click(
		within(await row("Forge 2026")).getByRole("button", { name: "Abrir" }),
	);
	await screen.findByRole("heading", { name: "Inicio", level: 1 });
	const [command] = core.send.mock.calls.map(([sent]) => sent);
	expect(command).toMatchObject({
		kind: "career.load",
		expectedPosition: 0,
		payload: { id },
	});
	expect(router.state.location.pathname).toBe("/carrera");
	expect(router.state.location.search).toEqual({
		session: command?.sessionId,
	});
});

test("L3: a career that fails to open says so in its row and the list stays", async () => {
	const [later] = careers.create({ name: "Futura" }, { name: "Sigue" });
	const { user } = await openLoad();
	const refused = await row("Futura");
	// A newer game wrote it after the list was read.
	careers.tooNew(later as string);
	await user.click(within(refused).getByRole("button", { name: "Abrir" }));
	expect((await within(refused).findByRole("alert")).textContent).toBe(
		"Esta carrera es de una versión más nueva del juego. Actualiza el juego para abrirla.",
	);
	expect(screen.getByRole("heading", { name: "Cargar carrera" })).toBeTruthy();
	expect(rowNames()).toEqual(["Sigue", "Futura"]);
});

test("B6: Borrar asks first; cancelling keeps the career and confirming deletes it", async () => {
	careers.create({ name: "Forge 2026" }, { name: "Otra" });
	const { user, careers: library } = await openLoad();
	const forge = await row("Forge 2026");
	await user.click(within(forge).getByRole("button", { name: "Borrar" }));
	const dialog = await screen.findByRole("alertdialog", {
		name: "¿Borrar Forge 2026?",
	});
	await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
	expect(library.remove).not.toHaveBeenCalled();
	expect(await row("Forge 2026")).toBeTruthy();

	await user.click(
		within(await row("Forge 2026")).getByRole("button", { name: "Borrar" }),
	);
	const confirm = await screen.findByRole("alertdialog");
	await user.click(within(confirm).getByRole("button", { name: "Borrar" }));
	await waitFor(() => expect(rowNames()).toEqual(["Otra"]));
});

test("B6: deleting the last career leaves an empty list", async () => {
	careers.create({ name: "Única" });
	const { user } = await openLoad();
	await user.click(
		within(await row("Única")).getByRole("button", { name: "Borrar" }),
	);
	await user.click(
		within(await screen.findByRole("alertdialog")).getByRole("button", {
			name: "Borrar",
		}),
	);
	expect(await screen.findByText("No hay carreras guardadas.")).toBeTruthy();
	expect(screen.queryByRole("listitem")).toBeNull();
});

test("B6: an open career is not deleted and its row says why (career-busy)", async () => {
	careers.create({ name: "Abierta" });
	const { user } = await openLoad();
	await user.click(
		within(await row("Abierta")).getByRole("button", { name: "Abrir" }),
	);
	await screen.findByRole("heading", { name: "Inicio", level: 1 });
	await user.click(screen.getByRole("button", { name: "Menú principal" }));
	await user.click(await screen.findByRole("button", { name: "Cargar" }));
	const open = await row("Abierta");
	await user.click(within(open).getByRole("button", { name: "Borrar" }));
	await user.click(
		within(await screen.findByRole("alertdialog")).getByRole("button", {
			name: "Borrar",
		}),
	);
	expect((await within(open).findByRole("alert")).textContent).toBe(
		"Esta carrera ya está abierta.",
	);
	expect(rowNames()).toEqual(["Abierta"]);
});

test("a list the library cannot read says so", async () => {
	const apis = careers.apis();
	await openLoad({
		apis,
		library: {
			...apis.careers,
			list: async () => ({
				ok: false,
				error: { code: "core-timeout", params: {} },
			}),
		},
	});
	expect((await screen.findByRole("alert")).textContent).toBe(
		"El núcleo no respondió a tiempo.",
	);
});
