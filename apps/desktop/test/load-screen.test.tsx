import {
	chmodSync,
	existsSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { client } from "../src/core-host/career.fixtures";
import { AssetsProvider } from "../src/renderer/assets";
import { CAREER_ENTRY_DELAY_MS } from "../src/renderer/careers/career-entry";
import { createAppRouter } from "../src/renderer/router";
import type { CareersApi } from "../src/shared/bridge";
import { careersCore } from "./careers-core";
import { fakeAssets } from "./fake-assets";
import { renderWithCore } from "./season-core";

// Plan 28, #807, #809 and #810: the «Cargar» screen (L2, L3, B4 to B6, X1
// and X2), with real career files.

afterEach(cleanup);
afterEach(() => vi.restoreAllMocks());

/** A folder outside the careers one, as the user's Documents. */
let documents: string | undefined;
const outside = (name: string) => {
	documents ??= mkdtempSync(join(tmpdir(), "rift-documents-"));
	return join(documents, name);
};
afterEach(() => {
	if (documents) rmSync(documents, { recursive: true, force: true });
	documents = undefined;
});

const careers = careersCore();
/** Another game's careers folder, to import from. */
const source = careersCore();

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

/** Waits for the career's home, then goes back to «Cargar» (#1490). */
async function backToLoad(user: ReturnType<typeof userEvent.setup>) {
	await screen.findByRole("heading", { name: "Inicio", level: 1 });
	await user.click(screen.getByRole("button", { name: "Menú principal" }));
	await user.click(await screen.findByRole("button", { name: "Cargar" }));
}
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
	).toEqual(["Abrir", "Copias", "Exportar", "Borrar"]);
	// An ironman career restores no copies (B5).
	expect(
		within(iron)
			.getAllByRole("button")
			.map((button) => button.textContent),
	).toEqual(["Abrir", "Exportar", "Borrar"]);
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
	expect(within(forge).getByRole("button", { name: "Export" })).toBeTruthy();
	expect(within(forge).getByRole("button", { name: "Delete" })).toBeTruthy();
	expect(screen.getByRole("button", { name: "Import" })).toBeTruthy();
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

test("L2: a damaged file says it cannot be opened nor exported and can still be deleted", async () => {
	careers.damaged("roto");
	const { user, careers: library } = await openLoad();
	const damaged = await row("Carrera dañada");
	expect(within(damaged).getByText("No se puede abrir")).toBeTruthy();
	expect(
		within(damaged)
			.getAllByRole("button")
			.map((button) => button.textContent),
	).toEqual(["Exportar", "Borrar"]);
	const exportButton = within(damaged).getByRole("button", {
		name: "Exportar",
	});
	expect(exportButton.hasAttribute("disabled")).toBe(true);
	await user.click(exportButton);
	expect(library.export).not.toHaveBeenCalled();
});

const buttonsOf = (item: HTMLElement) =>
	within(item)
		.getAllByRole("button")
		.map((button) => button.textContent);

test("L7: a career the disk could not read says why and only offers to try again", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	using _ = careers.unreadable(id as string);
	const { user, careers: library } = await openLoad();
	const unread = () => row("No se ha podido leer");
	const retry = async () =>
		within(await unread()).getByRole("button", { name: "Reintentar" });
	expect(buttonsOf(await unread())).toEqual(["Reintentar"]);
	expect(
		within(await unread()).getByText("El disco falló al leerla."),
	).toBeTruthy();
	expect(screen.queryByText("No se puede abrir")).toBeNull();

	// The disk still fails: it cannot be pressed meanwhile, and stays after.
	const answer = library.list.getMockImplementation();
	let release = () => {};
	library.list.mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				release = () => resolve(answer?.() as never);
			}),
	);
	await user.click(await retry());
	await waitFor(async () =>
		expect((await retry()).getAttribute("aria-disabled")).toBe("true"),
	);
	expect(document.activeElement).toBe(await retry());
	release();
	await waitFor(async () =>
		expect((await retry()).getAttribute("aria-disabled")).not.toBe("true"),
	);
	expect(library.list).toHaveBeenCalledTimes(2);
	expect(document.activeElement).toBe(await retry());
	expect(buttonsOf(await unread())).toEqual(["Reintentar"]);
	expect(
		within(await unread()).getByText("El disco falló al leerla."),
	).toBeTruthy();
});

test("L7: Reintentar brings back the row of a career the disk reads again, with the focus", async () => {
	const [id] = careers.create({ name: "Forge 2026" }, { name: "Otra" });
	const disk = careers.unreadable(id as string);
	try {
		const { user } = await openLoad();
		const unread = await row("No se ha podido leer");
		expect(document.activeElement).toBe(document.body);
		disk.mockRestore();
		await user.click(
			within(unread).getByRole("button", { name: "Reintentar" }),
		);
	} finally {
		disk.mockRestore();
	}
	const forge = await row("Forge 2026");
	expect(buttonsOf(forge)).toEqual(["Abrir", "Copias", "Exportar", "Borrar"]);
	expect(screen.queryByText("No se ha podido leer")).toBeNull();
	await waitFor(() => expect(document.activeElement).toBe(forge));
	expect(screen.getByRole("status").textContent).toBe(
		"Forge 2026 ya se puede leer.",
	);
});

test("L7: the row of a career the disk could not read speaks English too", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	using _ = careers.unreadable(id as string);
	await openLoad({ locale: "en-US" });
	const unread = await row("Could not be read");
	expect(
		within(unread).getByText("The disk failed while reading it."),
	).toBeTruthy();
	expect(within(unread).getByRole("button", { name: "Retry" })).toBeTruthy();
});

test("X1: exporting a career the disk stopped reading leaves only its reason and Reintentar", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	const { user, dialogs } = await openLoad();
	dialogs.save = outside("forge.rlcareer");
	const forge = await row("Forge 2026");
	using _ = careers.unreadable(id as string);
	await user.click(within(forge).getByRole("button", { name: "Exportar" }));
	const unread = await row("No se ha podido leer");
	expect(buttonsOf(unread)).toEqual(["Reintentar"]);
	expect(within(unread).getByText("El disco falló al leerla.")).toBeTruthy();
	expect(screen.queryByRole("listitem", { name: "Forge 2026" })).toBeNull();
	await waitFor(() => expect(document.activeElement).toBe(unread));
	expect(screen.getByRole("status").textContent).toBe(
		"No se ha podido leer. El disco falló al leerla.",
	);
	expect(existsSync(dialogs.save)).toBe(false);
});

test("X1: exporting a career that is damaged since the list was read says so in its row", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	const { user, dialogs } = await openLoad();
	dialogs.save = outside("forge.rlcareer");
	const forge = await row("Forge 2026");
	careers.damaged(id as string);
	await user.click(within(forge).getByRole("button", { name: "Exportar" }));
	const damaged = await row("Carrera dañada");
	expect((await within(damaged).findByRole("alert")).textContent).toBe(
		"Esta carrera está dañada y no se puede abrir.",
	);
	expect(buttonsOf(damaged)).toEqual(["Exportar", "Borrar"]);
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

test("B6: a career opened in this run can be deleted from «Cargar» (#809)", async () => {
	careers.create({ name: "Abierta" }, { name: "Otra" });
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
	await waitFor(() => expect(rowNames()).toEqual(["Otra"]));
	expect(screen.queryByRole("alert")).toBeNull();
});

test("B6: an open career is not deleted and its row says why (career-busy)", async () => {
	const [id] = careers.create({ name: "Abierta" });
	const { user, host } = await openLoad();
	// A session still holds it; «Menú principal» would have ended it (M5).
	client(host).send("career.load", { id: id as string });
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

test("X1: Exportar copies the career to the file the save dialog names", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	const { user, careers: library, dialogs } = await openLoad();
	dialogs.save = outside("Forge 2026.rlcareer");
	const forge = await row("Forge 2026");
	await user.click(within(forge).getByRole("button", { name: "Exportar" }));
	await waitFor(() => expect(library.export).toHaveResolved());
	expect(library.export).toHaveBeenCalledWith(id);
	expect(existsSync(dialogs.save)).toBe(true);
	expect(screen.queryByRole("alert")).toBeNull();
	expect(
		within(forge)
			.getByRole("button", { name: "Exportar" })
			.hasAttribute("disabled"),
	).toBe(false);
});

test("X1: cancelling the save dialog shows nothing", async () => {
	careers.create({ name: "Forge 2026" });
	const { user, careers: library } = await openLoad();
	await user.click(
		within(await row("Forge 2026")).getByRole("button", { name: "Exportar" }),
	);
	await waitFor(() => expect(library.export).toHaveResolved());
	expect(screen.queryByRole("alert")).toBeNull();
	expect(rowNames()).toEqual(["Forge 2026"]);
});

test("X1: an export into the careers folder says why in its row", async () => {
	careers.create({ name: "Forge 2026" }, { name: "Otra" });
	const { user, dialogs } = await openLoad();
	dialogs.save = join(careers.folder(), "Forge 2026.rlcareer");
	const forge = await row("Forge 2026");
	await user.click(within(forge).getByRole("button", { name: "Exportar" }));
	expect((await within(forge).findByRole("alert")).textContent).toBe(
		"No se pudo exportar la carrera. No se puede exportar dentro de la carpeta de las carreras. Elige otra carpeta.",
	);
	expect(within(await row("Otra")).queryByRole("alert")).toBeNull();
	expect(existsSync(dialogs.save)).toBe(false);
});

test("X1: the reason of a failed export speaks English too", async () => {
	careers.create({ name: "Forge 2026" });
	const { user, dialogs } = await openLoad({ locale: "en-US" });
	dialogs.save = join(careers.folder(), "Forge 2026.rlcareer");
	const forge = await row("Forge 2026");
	await user.click(within(forge).getByRole("button", { name: "Export" }));
	expect((await within(forge).findByRole("alert")).textContent).toBe(
		"The career could not be exported. A career cannot be exported into the careers folder. Choose another folder.",
	);
});

test("X2: Importar adds the chosen file as a new career and opens it", async () => {
	careers.create({ name: "Forge 2026", ironman: true });
	const { user, careers: library, dialogs } = await openLoad();
	dialogs.save = outside("Forge 2026.rlcareer");
	await user.click(
		within(await row("Forge 2026")).getByRole("button", { name: "Exportar" }),
	);
	await waitFor(() => expect(library.export).toHaveResolved());
	dialogs.open = dialogs.save;
	await user.click(screen.getByRole("button", { name: "Importar" }));
	await backToLoad(user);
	const imported = await row("Forge 2026 (2)");
	expect(within(imported).getByText("Ironman")).toBeTruthy();
	expect(rowNames()).toEqual(["Forge 2026 (2)", "Forge 2026"]);
	expect(screen.queryByRole("alert")).toBeNull();
});

test("X2: cancelling the open dialog shows nothing", async () => {
	careers.create({ name: "Forge 2026" });
	const { user, careers: library } = await openLoad();
	await row("Forge 2026");
	await user.click(screen.getByRole("button", { name: "Importar" }));
	await waitFor(() => expect(library.import).toHaveResolved());
	expect(screen.queryByRole("alert")).toBeNull();
	expect(rowNames()).toEqual(["Forge 2026"]);
});

test("X2: a file that is not a career says why under the title", async () => {
	careers.create({ name: "Forge 2026" });
	const { user, dialogs } = await openLoad();
	dialogs.open = outside("notas.rlcareer");
	writeFileSync(dialogs.open, "not a career");
	await row("Forge 2026");
	await user.click(screen.getByRole("button", { name: "Importar" }));
	const alert = await screen.findByRole("alert");
	expect(alert.textContent).toBe(
		"Este fichero no se puede importar: no es una carrera de Rift Legends o no se puede leer.",
	);
	expect(alert.closest("li")).toBeNull();
	expect(rowNames()).toEqual(["Forge 2026"]);
});

// Windows has no read-only folders for the owner.
test.skipIf(process.platform === "win32")(
	"X2: a careers folder that cannot be written says why under the title",
	async () => {
		careers.create({ name: "Forge 2026" });
		const { user, careers: library, dialogs } = await openLoad();
		dialogs.save = outside("Forge 2026.rlcareer");
		await user.click(
			within(await row("Forge 2026")).getByRole("button", {
				name: "Exportar",
			}),
		);
		await waitFor(() => expect(library.export).toHaveResolved());
		dialogs.open = dialogs.save;
		chmodSync(careers.folder(), 0o555);
		try {
			await user.click(screen.getByRole("button", { name: "Importar" }));
			expect((await screen.findByRole("alert")).textContent).toBe(
				"No se pudo guardar la carrera. No se puede escribir en la carpeta de las carreras.",
			);
		} finally {
			chmodSync(careers.folder(), 0o755);
		}
		expect(rowNames()).toEqual(["Forge 2026"]);
	},
);

test("X2: Importar works with no saved careers", async () => {
	const { user, dialogs } = await openLoad();
	expect(await screen.findByText("No hay carreras guardadas.")).toBeTruthy();
	source.create({ name: "Traída" });
	const [file] = readdirSync(source.folder()).filter((name) =>
		name.endsWith(".sqlite"),
	);
	dialogs.open = join(source.folder(), file as string);
	await user.click(screen.getByRole("button", { name: "Importar" }));
	await backToLoad(user);
	expect(await row("Traída")).toBeTruthy();
	expect(screen.queryByText("No hay carreras guardadas.")).toBeNull();
});

/** The «Copias» dialog of a career, opened from its row. */
async function openBackups(
	user: ReturnType<typeof userEvent.setup>,
	name: string,
	button = "Copias",
) {
	await user.click(
		within(await row(name)).getByRole("button", { name: button }),
	);
	return screen.findByRole("alertdialog");
}

const copyNames = (dialog: HTMLElement) =>
	within(within(dialog).getByRole("list"))
		.getAllByRole("listitem")
		.map((item) => item.getAttribute("aria-label"));

test("B4: Copias lists the career's copies with their game date and when they were saved", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	careers.backup(
		id as string,
		"month-2026-02",
		"2026-02-01",
		"2026-11-20T10:00:00Z",
	);
	careers.backup(
		id as string,
		"month-2026-03",
		"2026-03-01",
		"2026-11-21T10:00:00Z",
	);
	careers.played(id as string, "2026-03-10");
	const { user } = await openLoad();
	const dialog = await openBackups(user, "Forge 2026");
	expect(dialog.getAttribute("aria-labelledby")).toBeTruthy();
	expect(within(dialog).getByText("Copias de Forge 2026")).toBeTruthy();
	expect(copyNames(dialog)).toEqual(["1 mar 2026", "1 feb 2026"]);
	const march = within(dialog).getByRole("listitem", { name: "1 mar 2026" });
	expect(within(march).getByText("Copia mensual")).toBeTruthy();
	expect(within(march).getByText("Guardada")).toBeTruthy();
	expect(within(march).getByText(/^21 nov 2026/)).toBeTruthy();
	expect(within(march).getByRole("button", { name: "Restaurar" })).toBeTruthy();
	await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
	await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
});

test("B4: Restaurar asks first, then puts the copy in place, keeps the career as a safety copy and opens it", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	careers.backup(
		id as string,
		"month-2026-02",
		"2026-02-01",
		"2026-11-20T10:00:00Z",
	);
	careers.played(id as string, "2026-03-10");
	const { user, careers: library } = await openLoad();
	const forge = await row("Forge 2026");
	expect(within(forge).getByText("10 mar 2026")).toBeTruthy();
	const dialog = await openBackups(user, "Forge 2026");
	await user.click(within(dialog).getByRole("button", { name: "Restaurar" }));
	const confirm = await screen.findByRole("alertdialog", {
		name: "¿Restaurar la copia del 1 feb 2026?",
	});
	expect(
		within(confirm).getByText(
			"La carrera vuelve al 1 feb 2026. La actual se guarda como copia de seguridad, así que se puede deshacer.",
		),
	).toBeTruthy();
	await user.click(within(confirm).getByRole("button", { name: "Cancelar" }));
	expect(library.restore).not.toHaveBeenCalled();

	await user.click(within(dialog).getByRole("button", { name: "Restaurar" }));
	await user.click(
		within(
			await screen.findByRole("alertdialog", {
				name: "¿Restaurar la copia del 1 feb 2026?",
			}),
		).getByRole("button", { name: "Restaurar" }),
	);
	await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
	expect(library.restore).toHaveBeenCalledWith(id, "month-2026-02");
	await backToLoad(user);
	expect(
		await within(await row("Forge 2026")).findByText("1 feb 2026"),
	).toBeTruthy();

	const again = await openBackups(user, "Forge 2026");
	expect(copyNames(again)).toEqual(["10 mar 2026", "1 feb 2026"]);
	const safety = within(again).getByRole("listitem", { name: "10 mar 2026" });
	expect(within(safety).getByText("Copia de seguridad")).toBeTruthy();
});

test("B4: Copias shows the copy made before an update apart from the one before a restore", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	careers.backup(id as string, "safety", "2026-03-10", "2026-11-22T10:00:00Z");
	careers.backup(
		id as string,
		"safety-migrate",
		"2026-03-05",
		"2026-11-21T10:00:00Z",
	);
	const { user } = await openLoad();
	const dialog = await openBackups(user, "Forge 2026");
	expect(copyNames(dialog)).toEqual(["10 mar 2026", "5 mar 2026"]);
	const migrate = within(dialog).getByRole("listitem", { name: "5 mar 2026" });
	expect(within(migrate).getByText("Copia antes de actualizar")).toBeTruthy();
});

test("B4: a career with no copies says so", async () => {
	careers.create({ name: "Nueva" });
	const { user } = await openLoad();
	const dialog = await openBackups(user, "Nueva");
	expect(within(dialog).getByText("Aún no hay copias.")).toBeTruthy();
	expect(
		within(dialog).queryByRole("button", { name: "Restaurar" }),
	).toBeNull();
});

test("B4: a copy that cannot be restored says why in the dialog", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	careers.backup(
		id as string,
		"month-2026-02",
		"2026-02-01",
		"2026-11-20T10:00:00Z",
	);
	const { user } = await openLoad();
	const dialog = await openBackups(user, "Forge 2026");
	// The copy goes away after the dialog listed it.
	rmSync(join(careers.folder(), "backups"), { recursive: true });
	await user.click(within(dialog).getByRole("button", { name: "Restaurar" }));
	await user.click(
		within(
			await screen.findByRole("alertdialog", { name: /^¿Restaurar/ }),
		).getByRole("button", { name: "Restaurar" }),
	);
	expect((await within(dialog).findByRole("alert")).textContent).toBe(
		"Esa copia ya no existe o no se puede leer.",
	);
});

test("B5: a damaged career with copies offers Restaurar copia, which brings it back and opens it", async () => {
	const [id] = careers.create({ name: "Rota" });
	careers.backup(
		id as string,
		"month-2026-02",
		"2026-02-01",
		"2026-11-20T10:00:00Z",
	);
	careers.damaged(id as string);
	const { user } = await openLoad();
	const damaged = await row("Carrera dañada");
	expect(
		within(damaged)
			.getAllByRole("button")
			.map((button) => button.textContent),
	).toEqual(["Restaurar copia", "Exportar", "Borrar"]);
	const dialog = await openBackups(user, "Carrera dañada", "Restaurar copia");
	await user.click(within(dialog).getByRole("button", { name: "Restaurar" }));
	await user.click(
		within(
			await screen.findByRole("alertdialog", { name: /^¿Restaurar/ }),
		).getByRole("button", { name: "Restaurar" }),
	);
	await backToLoad(user);
	const restored = await row("Rota");
	expect(within(restored).getByText("1 feb 2026")).toBeTruthy();
	expect(screen.queryByRole("listitem", { name: "Carrera dañada" })).toBeNull();
});

test.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
	"B5: a damaged career whose copies cannot be read still offers them, to try again",
	async () => {
		const [id] = careers.create({ name: "Rota" });
		careers.backup(
			id as string,
			"month-2026-02",
			"2026-02-01",
			"2026-11-20T10:00:00Z",
		);
		careers.damaged(id as string);
		const copies = join(careers.folder(), "backups", id as string);
		chmodSync(copies, 0o000);
		try {
			const { user } = await openLoad();
			const dialog = await openBackups(
				user,
				"Carrera dañada",
				"Restaurar copia",
			);
			await within(dialog).findByRole("alert");
			chmodSync(copies, 0o755);
			await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
			const again = await openBackups(
				user,
				"Carrera dañada",
				"Restaurar copia",
			);
			expect(copyNames(again)).toEqual(["1 feb 2026"]);
		} finally {
			chmodSync(copies, 0o755);
		}
	},
);

test("B5: a damaged ironman career offers only its last copy", async () => {
	const [id] = careers.create({ name: "Hierro", ironman: true });
	careers.backup(
		id as string,
		"month-2026-02",
		"2026-02-01",
		"2026-11-20T10:00:00Z",
	);
	careers.backup(
		id as string,
		"month-2026-03",
		"2026-03-01",
		"2026-11-21T10:00:00Z",
	);
	careers.damaged(id as string);
	const { user } = await openLoad();
	const dialog = await openBackups(user, "Carrera dañada", "Restaurar copia");
	expect(copyNames(dialog)).toEqual(["1 mar 2026"]);
});

test("B5: a damaged ironman career with no copies can only be deleted", async () => {
	const [id] = careers.create({ name: "Hierro", ironman: true });
	careers.damaged(id as string);
	await openLoad();
	const damaged = await row("Carrera dañada");
	expect(
		within(damaged).queryByRole("button", { name: "Restaurar copia" }),
	).toBeNull();
	const enabled = within(damaged)
		.getAllByRole("button")
		.filter((button) => !button.hasAttribute("disabled"))
		.map((button) => button.textContent);
	expect(enabled).toEqual(["Borrar"]);
});

test("B4: the copies speak English too", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	careers.backup(
		id as string,
		"month-2026-02",
		"2026-02-01",
		"2026-11-20T10:00:00Z",
	);
	careers.backup(id as string, "safety", "2026-03-10", "2026-11-22T10:00:00Z");
	careers.backup(
		id as string,
		"safety-migrate",
		"2026-03-05",
		"2026-11-21T10:00:00Z",
	);
	const { user } = await openLoad({ locale: "en-US" });
	const dialog = await openBackups(user, "Forge 2026", "Backups");
	expect(within(dialog).getByText("Backups of Forge 2026")).toBeTruthy();
	const safety = within(dialog).getByRole("listitem", { name: "Mar 10, 2026" });
	expect(within(safety).getByText("Safety backup")).toBeTruthy();
	expect(within(safety).getByText("Game date")).toBeTruthy();
	expect(within(safety).getByText("Saved")).toBeTruthy();
	const migrate = within(dialog).getByRole("listitem", { name: "Mar 5, 2026" });
	expect(within(migrate).getByText("Backup before an update")).toBeTruthy();
	const monthly = within(dialog).getByRole("listitem", { name: "Feb 1, 2026" });
	expect(within(monthly).getByText("Monthly backup")).toBeTruthy();
	expect(within(dialog).getByRole("button", { name: "Close" })).toBeTruthy();
	await user.click(within(monthly).getByRole("button", { name: "Restore" }));
	const confirm = await screen.findByRole("alertdialog", {
		name: "Restore the backup of Feb 1, 2026?",
	});
	expect(
		within(confirm).getByText(
			"The career goes back to Feb 1, 2026. The current one is kept as a safety backup, so this can be undone.",
		),
	).toBeTruthy();
});

/** A closed career at 10 Mar 2026 with a monthly copy of 1 Feb 2026. */
function withCopy(ironman = false) {
	const id = careers.create({ name: "Forge 2026", ironman })[0] as string;
	careers.backup(id, "month-2026-02", "2026-02-01", "2026-11-20T10:00:00Z");
	careers.played(id, "2026-03-10");
	return id;
}

const backupsOf = async (
	library: ReturnType<typeof careers.apis>["careers"],
	id: string,
) => {
	const listed: { ok: boolean; backups?: { copy: string }[] } =
		await library.backups(id);
	return listed.backups?.map(({ copy }) => copy);
};

// #1830: what the confirmation says is what the restore then does.
const damage = {
	name: { es: "Carrera dañada", en: "Damaged career" },
	button: { es: "Restaurar copia", en: "Restore a backup" },
	es: "La carrera vuelve al 1 feb 2026. La actual está dañada y no se guarda, así que no se puede deshacer.",
	en: "The career goes back to Feb 1, 2026. The current one is damaged and is not kept, so this cannot be undone.",
};
const newer = {
	es: "La carrera vuelve al 1 feb 2026. La actual se guarda como copia de seguridad, pero solo podrás volver a ella cuando actualices el juego.",
	en: "The career goes back to Feb 1, 2026. The current one is kept as a safety backup, but you can only go back to it after updating the game.",
};
/** The meta still reads well; only reading the state finds it. */
const breakState = (state: object) => {
	Object.assign(state, { history: "gone" });
};
const CONFIRMATIONS = [
	{
		career: "a sound career",
		ironman: false,
		change: () => {},
		name: { es: "Forge 2026", en: "Forge 2026" },
		button: { es: "Copias", en: "Backups" },
		es: "La carrera vuelve al 1 feb 2026. La actual se guarda como copia de seguridad, así que se puede deshacer.",
		en: "The career goes back to Feb 1, 2026. The current one is kept as a safety backup, so this can be undone.",
		keeps: true,
		undo: { ok: true },
	},
	{
		career: "a career of a newer version",
		ironman: false,
		change: careers.tooNew,
		name: { es: "Forge 2026", en: "Forge 2026" },
		button: { es: "Copias", en: "Backups" },
		...newer,
		keeps: true,
		undo: { ok: false, error: { code: "career-too-new", params: {} } },
	},
	{
		career: "a career of newer rules under the same schema (#1948)",
		ironman: false,
		change: careers.newerRules,
		name: { es: "Forge 2026", en: "Forge 2026" },
		button: { es: "Copias", en: "Backups" },
		...newer,
		keeps: true,
		undo: { ok: false, error: { code: "career-too-new", params: {} } },
	},
	{
		career: "a career whose damaged state the list does not know (#1948)",
		ironman: false,
		change: (id: string) => careers.edit(id, breakState),
		name: { es: "Forge 2026", en: "Forge 2026" },
		button: { es: "Copias", en: "Backups" },
		es: damage.es,
		en: damage.en,
		keeps: false,
		undo: { ok: false, error: { code: "unknown-backup", params: {} } },
	},
	{
		career: "a damaged career",
		ironman: false,
		change: careers.damaged,
		...damage,
		keeps: false,
		undo: { ok: false, error: { code: "unknown-backup", params: {} } },
	},
	{
		career: "a damaged ironman career",
		ironman: true,
		change: careers.damaged,
		...damage,
		keeps: false,
		undo: { ok: false, error: { code: "ironman", params: {} } },
	},
] as const;

test.each(CONFIRMATIONS)(
	"I1: the confirmation says whether restoring $career can be undone",
	async ({ ironman, change, name, button, es, en, keeps, undo }) => {
		const id = withCopy(ironman);
		change(id);

		const english = await openLoad({ locale: "en-US" });
		let dialog = await openBackups(english.user, name.en, button.en);
		await english.user.click(
			await within(dialog).findByRole("button", { name: "Restore" }),
		);
		expect(
			(await screen.findByRole("alertdialog", { name: /^Restore the/ }))
				.textContent,
		).toContain(en);
		cleanup();

		const { user, careers: library } = await openLoad();
		dialog = await openBackups(user, name.es, button.es);
		await user.click(
			await within(dialog).findByRole("button", { name: "Restaurar" }),
		);
		const confirm = await screen.findByRole("alertdialog", {
			name: /^¿Restaurar/,
		});
		expect(confirm.textContent).toContain(es);

		await user.click(
			within(confirm).getByRole("button", { name: "Restaurar" }),
		);
		await screen.findByRole("heading", { name: "Inicio", level: 1 });
		const copies = await backupsOf(library, id);
		if (!ironman) expect(copies?.includes("safety")).toBe(keeps);
		expect(await library.restore(id, "safety")).toEqual(undo);
	},
);

test("I1: a damaged ironman career whose copies are damaged too says none can be restored", async () => {
	const id = withCopy(true);
	const copy = new DatabaseSync(
		join(careers.folder(), "backups", id, "month-2026-02.sqlite"),
	);
	copy.exec("UPDATE state SET state = '{}'");
	copy.close();
	careers.damaged(id);
	const { user } = await openLoad();
	const dialog = await openBackups(user, "Carrera dañada", "Restaurar copia");
	expect(
		await within(dialog).findByText(
			"No hay ninguna copia que se pueda restaurar.",
		),
	).toBeTruthy();
	expect(within(dialog).queryByText("Aún no hay copias.")).toBeNull();
});

test("#1948: until the career is read the confirmation promises nothing and cannot restore", async () => {
	withCopy();
	const apis = careers.apis();
	const check = apis.careers.check.getMockImplementation();
	let release = () => {};
	const promise = new Promise<void>((resolve) => {
		release = resolve;
	});
	apis.careers.check.mockImplementation(async (career) => {
		await promise;
		return check?.(career) as never;
	});
	const { user } = await openLoad({ apis });
	const dialog = await openBackups(user, "Forge 2026");
	await user.click(
		await within(dialog).findByRole("button", { name: "Restaurar" }),
	);
	const confirm = await screen.findByRole("alertdialog", {
		name: /^¿Restaurar/,
	});
	expect(within(confirm).getByRole("status").textContent).toBe("Cargando");
	expect(confirm.textContent).not.toContain("La actual");
	const action = within(confirm).getByRole("button", { name: "Restaurar" });
	expect(action.matches(":disabled, [aria-disabled=true]")).toBe(true);
	await user.click(action);
	expect(apis.careers.restore).not.toHaveBeenCalled();
	expect(confirm.isConnected).toBe(true);

	release();
	await within(confirm).findByText(/así que se puede deshacer\.$/);
	await user.click(action);
	await screen.findByRole("heading", { name: "Inicio", level: 1 });
	expect(apis.careers.restore).toHaveBeenCalledOnce();
});

test("#1948: a career that cannot be read now says why instead of promising, and is not restored", async () => {
	withCopy();
	const apis = careers.apis();
	apis.careers.check.mockResolvedValue({
		ok: false,
		error: { code: "career-busy", params: {} },
	} as never);
	const { user } = await openLoad({ apis });
	const dialog = await openBackups(user, "Forge 2026");
	await user.click(
		await within(dialog).findByRole("button", { name: "Restaurar" }),
	);
	const confirm = await screen.findByRole("alertdialog", {
		name: /^¿Restaurar/,
	});
	expect(await within(confirm).findByRole("alert")).toBeTruthy();
	expect(confirm.textContent).not.toContain("La actual");
	await user.click(within(confirm).getByRole("button", { name: "Restaurar" }));
	expect(apis.careers.restore).not.toHaveBeenCalled();
});

test("#1948: closing Copias tells the list of the damage it found, not before", async () => {
	const id = withCopy();
	careers.edit(id, breakState);
	const { user, careers: library } = await openLoad();
	const dialog = await openBackups(user, "Forge 2026");
	await user.click(
		await within(dialog).findByRole("button", { name: "Restaurar" }),
	);
	const confirm = await screen.findByRole("alertdialog", {
		name: /^¿Restaurar/,
	});
	await within(confirm).findByText(damage.es);
	expect(library.list).toHaveBeenCalledOnce();
	await user.click(within(confirm).getByRole("button", { name: "Cancelar" }));
	await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
	const damaged = await row("Carrera dañada");
	expect(
		within(damaged).getByRole("button", { name: "Restaurar copia" }),
	).toBeTruthy();
	// «Copias» is gone with the row it was in.
	await waitFor(() => expect(document.activeElement).toBe(damaged));
	expect(screen.getByRole("status").textContent).toBe("Carrera dañada");
});

/**
 * «Cargar» with a restore the host only answers after `release`: behind the
 * loading screen, or in its first 150 ms, which `uncovered` never lets pass.
 */
async function restoring({ uncovered = false } = {}) {
	if (uncovered) {
		const later = globalThis.setTimeout;
		vi.spyOn(globalThis, "setTimeout").mockImplementation(((
			run: () => void,
			ms?: number,
		) =>
			ms === CAREER_ENTRY_DELAY_MS
				? undefined
				: later(run, ms)) as typeof setTimeout);
	}
	const id = withCopy();
	careers.backup(id, "month-2026-03", "2026-03-01", "2026-11-21T10:00:00Z");
	const apis = careers.apis();
	const restore = apis.careers.restore.getMockImplementation();
	let release = () => {};
	const promise = new Promise<void>((resolve) => {
		release = resolve;
	});
	apis.careers.restore.mockImplementation(async (career, copy) => {
		await promise;
		return restore?.(career, copy) as never;
	});
	const { user } = await openLoad({ apis });
	const dialog = await openBackups(user, "Forge 2026");
	const copy = within(dialog).getByRole("listitem", { name: "1 feb 2026" });
	await user.click(within(copy).getByRole("button", { name: "Restaurar" }));
	await user.dblClick(
		within(
			await screen.findByRole("alertdialog", { name: /^¿Restaurar/ }),
		).getByRole("button", { name: "Restaurar" }),
	);
	if (uncovered)
		await waitFor(() =>
			expect(within(dialog).getByRole("status").textContent).toBe(
				"Restaurando la copia",
			),
		);
	else await screen.findByRole("status", { name: "Cargando la carrera" });
	return { id, user, dialog, library: apis.careers, core: apis.core, release };
}

/** Holds the `career.load` of `core` until it is let `go`, or refuses it. */
function holdLoad(core: ReturnType<typeof careers.apis>["core"]) {
	const send = core.send.getMockImplementation();
	let answer = (_refused: boolean) => {};
	const held = new Promise<boolean>((resolve) => {
		answer = resolve;
	});
	core.send.mockImplementation(async (command) => {
		if (command.kind === "career.load" && (await held))
			return { ok: false, error: { code: "internal-error" } } as never;
		return send?.(command) as never;
	});
	return { go: () => answer(false), refuse: () => answer(true) };
}

test("#1978: the loading screen says it restores the copy, then that it opens the career", async () => {
	const { user, core, release } = await restoring();
	const load = holdLoad(core);
	const shown = screen.getByRole("status", { name: "Cargando la carrera" });
	await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
	expect(within(shown).getByText("Restaurando la copia")).toBeTruthy();
	expect(within(shown).getByText("Forge 2026")).toBeTruthy();
	expect(within(shown).getByText("1 feb 2026")).toBeTruthy();
	await user.keyboard("{Escape}");
	expect(within(shown).getByText("Restaurando la copia")).toBeTruthy();
	release();
	await within(shown).findByText("Abriendo la carrera");
	await waitFor(() =>
		expect(core.send).toHaveBeenCalledWith(
			expect.objectContaining({ kind: "career.load" }),
		),
	);
	// «Copias» does not come back over the screen while the career opens.
	expect(screen.queryByRole("alertdialog", { hidden: true })).toBeNull();
	load.go();
	await screen.findByRole("heading", { name: "Inicio", level: 1 });
});

test("#1978: a restored career that fails to open says so in its row, which shows the copy's date", async () => {
	const { core, release } = await restoring();
	const load = holdLoad(core);
	release();
	load.refuse();
	const restored = await row("Forge 2026");
	expect(await within(restored).findByRole("alert")).toBeTruthy();
	expect(await within(restored).findByText("1 feb 2026")).toBeTruthy();
	expect(screen.queryByRole("alertdialog", { hidden: true })).toBeNull();
	expect(document.querySelector("[inert]")).toBeNull();
});

test("I2: until the loading screen covers it nothing else in the dialog acts and Escape keeps it open", async () => {
	const { id, user, dialog, library, release } = await restoring({
		uncovered: true,
	});
	const buttons = within(dialog).getAllByRole("button");
	// The pressed button keeps the focus, which a `disabled` one loses.
	await waitFor(() => expect(document.activeElement).toBe(buttons[1]));
	expect(buttons[1]?.matches(":disabled")).toBe(false);
	expect(buttons.map((button) => button.textContent)).toEqual([
		"Restaurar",
		"Restaurar",
		"Cerrar",
	]);
	for (const button of buttons) {
		expect(button.matches(":disabled, [aria-disabled=true]")).toBe(true);
		await user.click(button);
	}
	await user.keyboard("{Escape}");
	expect(screen.getAllByRole("alertdialog")).toEqual([dialog]);
	expect(within(dialog).getByRole("status").textContent).toBe(
		"Restaurando la copia",
	);

	release();
	await screen.findByRole("heading", { name: "Inicio", level: 1 });
	expect(library.restore.mock.calls).toEqual([[id, "month-2026-02"]]);
});

test("I2: a restore that fails says why, and the dialog acts and closes again", async () => {
	const { id, user, library, release } = await restoring();
	rmSync(join(careers.folder(), "backups", id), { recursive: true });
	release();
	const dialog = await screen.findByRole("alertdialog");
	// Also behind the dialog, which hides the rest of the app from the roles.
	expect(document.querySelector(".startup-screen, [inert]")).toBeNull();
	await waitFor(() =>
		expect(dialog.contains(document.activeElement)).toBe(true),
	);
	expect((await within(dialog).findByRole("alert")).textContent).toBe(
		"Esa copia ya no existe o no se puede leer.",
	);
	expect(within(dialog).getByRole("status").textContent).toBe("");
	expect(
		within(dialog)
			.getAllByRole("button")
			.some((button) => button.matches(":disabled, [aria-disabled=true]")),
	).toBe(false);
	await user.keyboard("{Escape}");
	await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
	expect(library.restore).toHaveBeenCalledOnce();
});

test("B5: a restored damaged career opens even if its copies are slow to read", async () => {
	const id = withCopy();
	careers.damaged(id);
	const apis = careers.apis();
	const { user } = await openLoad({ apis });
	const dialog = await openBackups(user, "Carrera dañada", "Restaurar copia");
	await user.click(
		await within(dialog).findByRole("button", { name: "Restaurar" }),
	);
	apis.careers.backups.mockImplementation(() => new Promise(() => {}) as never);
	await user.click(
		within(
			await screen.findByRole("alertdialog", { name: /^¿Restaurar/ }),
		).getByRole("button", { name: "Restaurar" }),
	);
	expect(
		await screen.findByRole("heading", { name: "Inicio", level: 1 }),
	).toBeTruthy();
});
