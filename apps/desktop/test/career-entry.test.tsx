import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import type { CareersApi, CoreCommand } from "../src/shared/bridge";
import { careersCore } from "./careers-core";
import { fakeAssets } from "./fake-assets";
import { hostCore, renderWithCore } from "./season-core";

// #1490: every way into a career («Abrir», «Continuar», «Nueva carrera»,
// importing and restoring) shows a full-screen loading screen with the
// career's crest, name, season and game date until its home is ready. A
// refusal goes back to the screen it came from, with its error.

afterEach(cleanup);

let documents: string | undefined;
afterEach(() => {
	if (documents) rmSync(documents, { recursive: true, force: true });
	documents = undefined;
});

const careers = careersCore();

/** Holds the core's answer to `kind` until `release` is called. */
function gate(kind: CoreCommand["kind"]) {
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	let reached = false;
	return {
		get reached() {
			return reached;
		},
		release: () => release(),
		around: async (
			command: CoreCommand,
			send: () => ReturnType<ReturnType<typeof hostCore>["send"]>,
		) => {
			if (command.kind === kind) {
				reached = true;
				await held;
			}
			return send();
		},
	};
}

async function openApp(
	path: string,
	{
		locale = "es-ES",
		hold = gate("career.load"),
		library = (careers: CareersApi) => careers,
	} = {},
) {
	const apis = careers.apis();
	const core = hostCore(hold.around, apis.host);
	const router = createAppRouter(path);
	await renderWithCore(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={router} />
		</AssetsProvider>,
		core,
		locale,
		"fictional",
		library(apis.careers),
	);
	return { user: userEvent.setup(), router, hold, ...apis, core };
}

const loading = (name = "Cargando la carrera") =>
	screen.findByRole("status", { name });
const row = (name: string) => screen.findByRole("listitem", { name });
const home = () => screen.findByRole("heading", { name: "Inicio", level: 1 });

test("Abrir shows the loading screen with the crest, name, season and date until the home is ready", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	careers.played(id as string, "2026-03-10");
	const { user, hold } = await openApp("/cargar");
	const open = within(await row("Forge 2026")).getByRole("button", {
		name: "Abrir",
	});
	await user.click(open);
	const shown = await loading();
	await waitFor(() => expect(hold.reached).toBe(true));
	expect(within(shown).getByText("Forge 2026")).toBeTruthy();
	expect(within(shown).getByText("Temporada 2026")).toBeTruthy();
	expect(within(shown).getByText("10 mar 2026")).toBeTruthy();
	expect(within(shown).getByText("Abriendo la carrera")).toBeTruthy();
	expect(shown.querySelector("svg")).not.toBeNull();
	// Activity, never a progress bar (#1490).
	expect(within(shown).queryByRole("progressbar")).toBeNull();
	expect(shown.querySelector(".startup-progress")).toBeNull();
	// Focus moves to the screen, so it is never left on a hidden button.
	expect(document.activeElement === shown).toBe(true);
	expect(screen.queryByRole("heading", { name: "Inicio" })).toBeNull();

	hold.release();
	const heading = await home();
	await waitFor(() =>
		expect(
			screen.queryByRole("status", { name: "Cargando la carrera" }),
		).toBeNull(),
	);
	expect(document.activeElement === heading).toBe(true);
});

test("the screen stays until the home has its data, not only until career.load answers", async () => {
	careers.create({ name: "Forge 2026" });
	const hold = gate("career.load");
	const { user, core } = await openApp("/cargar", { hold });
	await user.click(
		within(await row("Forge 2026")).getByRole("button", { name: "Abrir" }),
	);
	await loading();
	// The career's overview is held: career.load has answered, the home has not.
	const query = core.query.getMockImplementation();
	let releaseOverview = () => {};
	const overview = new Promise<void>((resolve) => {
		releaseOverview = resolve;
	});
	core.query.mockImplementation(async (body) => {
		if (body.kind === "career.overview") await overview;
		return (query as typeof core.query)(body);
	});
	hold.release();
	await waitFor(() =>
		expect(
			core.query.mock.calls.some(([q]) => q.kind === "career.overview"),
		).toBe(true),
	);
	expect(await loading()).toBeTruthy();
	releaseOverview();
	await home();
	await waitFor(() =>
		expect(
			screen.queryByRole("status", { name: "Cargando la carrera" }),
		).toBeNull(),
	);
});

test("while a career opens, no other can be opened nor imported", async () => {
	careers.create({ name: "Primera" }, { name: "Segunda" });
	const { user, hold } = await openApp("/cargar");
	const first = within(await row("Primera")).getByRole("button", {
		name: "Abrir",
	});
	const second = within(await row("Segunda")).getByRole("button", {
		name: "Abrir",
	});
	await user.click(first);
	await waitFor(() => expect(hold.reached).toBe(true));
	// Also in the first 150 ms, before the screen shows.
	expect(second.getAttribute("aria-disabled")).toBe("true");
	expect(
		screen.getByRole("button", { name: "Importar" }).hasAttribute("disabled"),
	).toBe(true);
	hold.release();
	await home();
});

test("an older career says it is being updated", async () => {
	careers.create({ name: "Antigua" });
	await openApp("/cargar", {
		library: (api) => ({
			...api,
			list: async () => {
				const listed = await api.list();
				return listed.ok
					? {
							ok: true as const,
							careers: listed.careers.map((career) =>
								career.status === "ok"
									? { ...career, status: "upgrade" as const }
									: career,
							),
						}
					: listed;
			},
		}),
	}).then(async ({ user }) => {
		await user.click(
			within(await row("Antigua")).getByRole("button", { name: "Abrir" }),
		);
	});
	expect(
		within(await loading()).getByText("Actualizando la carrera"),
	).toBeTruthy();
});

test("a refused career.load goes back to the list with the error in its row", async () => {
	const [later] = careers.create({ name: "Futura" });
	const { user, hold } = await openApp("/cargar");
	const refused = await row("Futura");
	careers.tooNew(later as string);
	const open = within(refused).getByRole("button", { name: "Abrir" });
	await user.click(open);
	await loading();
	hold.release();
	expect((await within(refused).findByRole("alert")).textContent).toBe(
		"Esta carrera es de una versión más nueva del juego. Actualiza el juego para abrirla.",
	);
	expect(
		screen.queryByRole("status", { name: "Cargando la carrera" }),
	).toBeNull();
	expect(screen.getByRole("heading", { name: "Cargar carrera" })).toBeTruthy();
	await waitFor(() => expect(document.activeElement === open).toBe(true));
});

test("Continuar in the main menu shows the loading screen", async () => {
	const [id] = careers.create({ name: "Reciente" });
	careers.played(id as string, "2026-02-01");
	const { user, hold } = await openApp("/");
	await user.click(await screen.findByRole("button", { name: "Continuar" }));
	const shown = await loading();
	expect(within(shown).getByText("Reciente")).toBeTruthy();
	expect(within(shown).getByText("1 feb 2026")).toBeTruthy();
	hold.release();
	await home();
	await waitFor(() =>
		expect(
			screen.queryByRole("status", { name: "Cargando la carrera" }),
		).toBeNull(),
	);
});

test("Nueva carrera shows what the form knows: crest, name and season", async () => {
	const hold = gate("career.create");
	const { user } = await openApp("/nueva-carrera", { hold });
	await within(
		await screen.findByRole("radiogroup", { name: /^Equipos de / }),
	).findByRole("radio", { checked: true });
	await user.click(screen.getByRole("button", { name: "Siguiente" }));
	const name = await screen.findByRole("textbox", { name: "Nombre" });
	await user.type(name, "Mi carrera");
	const startButton = screen.getByRole("button", { name: "Empezar" });
	await user.click(startButton);
	await waitFor(() => expect(hold.reached).toBe(true));
	// «Ajustes de la carrera» (#1506): «Empezar» waits, also in the first 150 ms.
	expect(startButton.getAttribute("aria-disabled")).toBe("true");
	const shown = await loading();
	expect(within(shown).getByText("Mi carrera")).toBeTruthy();
	expect(within(shown).getByText(/^Temporada \d{4}$/)).toBeTruthy();
	expect(within(shown).getByText("Abriendo la carrera")).toBeTruthy();
	expect(shown.querySelector("svg")).not.toBeNull();
	hold.release();
	await home();
	await waitFor(() =>
		expect(
			screen.queryByRole("status", { name: "Cargando la carrera" }),
		).toBeNull(),
	);
});

// Windows has no read-only folders for the owner.
test.skipIf(process.platform === "win32")(
	"a refused career.create goes back to the form with its error",
	async () => {
		const hold = gate("career.create");
		const { user } = await openApp("/nueva-carrera", { hold });
		await within(
			await screen.findByRole("radiogroup", { name: /^Equipos de / }),
		).findByRole("radio", { checked: true });
		await user.click(screen.getByRole("button", { name: "Siguiente" }));
		const startButton = await screen.findByRole("button", { name: "Empezar" });
		await user.click(startButton);
		await loading();
		// The careers folder cannot be written, so the career cannot be saved.
		chmodSync(careers.folder(), 0o555);
		try {
			hold.release();
			// Behind the «No se pudo guardar» dialog, which hides the form from the
			// accessibility tree, so by its text and not its role.
			expect(
				(await screen.findByText(/^No se pudo guardar la carrera/)).closest(
					"[role=alert]",
				),
			).not.toBeNull();
		} finally {
			chmodSync(careers.folder(), 0o755);
		}
		expect(
			screen.queryByRole("status", { name: "Cargando la carrera" }),
		).toBeNull();
		// The «No se pudo guardar» dialog of every save, over the form.
		expect(
			await screen.findByRole("heading", { name: "No se pudo guardar" }),
		).toBeTruthy();
		expect(startButton.isConnected).toBe(true);
	},
);

test("importing a career opens it behind the loading screen", async () => {
	careers.create({ name: "Forge 2026" });
	documents = mkdtempSync(join(tmpdir(), "rift-documents-"));
	const { user, dialogs, careers: library, hold } = await openApp("/cargar");
	dialogs.save = join(documents, "Forge 2026.rlcareer");
	await user.click(
		within(await row("Forge 2026")).getByRole("button", { name: "Exportar" }),
	);
	await waitFor(() => expect(library.export).toHaveResolved());
	dialogs.open = dialogs.save;
	await user.click(screen.getByRole("button", { name: "Importar" }));
	const shown = await loading();
	expect(await within(shown).findByText("Forge 2026 (2)")).toBeTruthy();
	hold.release();
	await home();
	await waitFor(() =>
		expect(
			screen.queryByRole("status", { name: "Cargando la carrera" }),
		).toBeNull(),
	);
});

test("restoring a copy opens the restored career behind the loading screen", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	careers.backup(
		id as string,
		"month-2026-02",
		"2026-02-01",
		"2026-11-20T10:00:00Z",
	);
	careers.played(id as string, "2026-03-10");
	const { user, hold, careers: library } = await openApp("/cargar");
	await user.click(
		within(await row("Forge 2026")).getByRole("button", { name: "Copias" }),
	);
	const dialog = await screen.findByRole("alertdialog");
	await user.click(within(dialog).getByRole("button", { name: "Restaurar" }));
	await user.click(
		within(
			await screen.findByRole("alertdialog", { name: /^¿Restaurar/ }),
		).getByRole("button", { name: "Restaurar" }),
	);
	const shown = await loading();
	expect(library.restore).toHaveBeenCalledWith(id, "month-2026-02");
	expect(await within(shown).findByText("1 feb 2026")).toBeTruthy();
	expect(within(shown).getByText("Forge 2026")).toBeTruthy();
	hold.release();
	await home();
	await waitFor(() =>
		expect(
			screen.queryByRole("status", { name: "Cargando la carrera" }),
		).toBeNull(),
	);
});

test("the loading screen speaks English too", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	careers.played(id as string, "2026-03-10");
	const { user } = await openApp("/cargar", { locale: "en-US" });
	await user.click(
		within(await row("Forge 2026")).getByRole("button", { name: "Open" }),
	);
	const shown = await loading("Loading the career");
	expect(within(shown).getByText("Season 2026")).toBeTruthy();
	expect(within(shown).getByText("Mar 10, 2026")).toBeTruthy();
	expect(within(shown).getByText("Opening the career")).toBeTruthy();
});
