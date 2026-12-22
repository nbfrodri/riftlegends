import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { exportFileName, registerCareerFiles } from "../src/main/career-files";
import { careerChannels } from "../src/shared/bridge";

// Plan 28, #810: «Exportar» and «Importar» open main's native dialogs. The
// renderer names a career by its id and never sends a path: main takes the
// path from the dialog and the core checks the file.

type Handler = (event: { senderFrame: unknown }, ...args: unknown[]) => unknown;

const documents = join("/home", "ana", "Documents");

const careers = [
	{
		id: "c1",
		status: "ok",
		name: "Mi carrera",
		ironman: false,
		team: "t1",
		contentLabel: "real",
		gameDate: "2026-01-02",
		lastOpened: "2026-12-01T10:00:00.000Z",
		size: 10,
	},
	{ id: "broken", status: "damaged", size: 3 },
	{ id: "offline", status: "unreadable", reason: "disk-error" },
];

function setup({
	save = { canceled: false, filePath: "/home/ana/c1.rlcareer" },
	open = { canceled: false, filePaths: ["/home/ana/c1.rlcareer"] },
} = {}) {
	const mainFrame = { id: "main" };
	const closed: (() => void)[] = [];
	const window = {
		webContents: { mainFrame },
		once: (_: "closed", listener: () => void) => closed.push(listener),
	};
	const handlers = new Map<string, Handler>();
	const ipc = {
		handle: (channel: string, handler: Handler) =>
			handlers.set(channel, handler),
		removeHandler: (channel: string) => handlers.delete(channel),
	};
	const bridge = {
		library: vi.fn(async () => ({ ok: true, careers })),
		exportCareer: vi.fn(async () => ({ ok: true })),
		importCareer: vi.fn(async () => ({ ok: true, id: "n1" })),
	};
	const dialog = {
		showSaveDialog: vi.fn(async () => save),
		showOpenDialog: vi.fn(async () => open),
	};
	const warn = vi.fn();
	registerCareerFiles(window as never, ipc as never, {
		bridge: bridge as never,
		dialog: dialog as never,
		documents,
		warn,
	});
	const invoke = (
		channel: string,
		args: unknown[] = [],
		senderFrame: unknown = mainFrame,
	) =>
		Promise.resolve().then(() =>
			handlers.get(channel)?.({ senderFrame }, ...args),
		);
	return { window, handlers, bridge, dialog, invoke, closed, warn };
}

describe("exporting a career (X1)", () => {
	test("saves where the user chose, suggesting the career's name", async () => {
		const { invoke, bridge, dialog, window } = setup();
		expect(await invoke(careerChannels.export, ["c1"])).toEqual({
			ok: true,
			canceled: false,
		});
		expect(dialog.showSaveDialog).toHaveBeenCalledExactlyOnceWith(window, {
			defaultPath: join(documents, "Mi carrera.rlcareer"),
			filters: [{ name: "Rift Legends", extensions: ["rlcareer"] }],
			properties: ["showOverwriteConfirmation"],
		});
		expect(bridge.exportCareer).toHaveBeenCalledExactlyOnceWith(
			"c1",
			"/home/ana/c1.rlcareer",
		);
	});

	test("does nothing when the dialog is canceled", async () => {
		const { invoke, bridge } = setup({
			save: { canceled: true, filePath: "" },
		});
		expect(await invoke(careerChannels.export, ["c1"])).toEqual({
			ok: true,
			canceled: true,
		});
		expect(bridge.exportCareer).not.toHaveBeenCalled();
	});

	test("answers the core's refusal", async () => {
		const { invoke, bridge } = setup();
		const refusal = {
			ok: false,
			error: { code: "export-failed", params: { reason: "read-only" } },
		};
		bridge.exportCareer.mockResolvedValueOnce(refusal as never);
		expect(await invoke(careerChannels.export, ["c1"])).toEqual(refusal);
	});

	test.each([
		["a path", "/etc/passwd"],
		["a parent folder", "../c1"],
		["a number", 7],
		["nothing", undefined],
	])("rejects %s as the id without a dialog", async (_case, id) => {
		const { invoke, bridge, dialog } = setup();
		expect(await invoke(careerChannels.export, [id])).toEqual({
			ok: false,
			error: { code: "invalid-command", params: { path: "id" } },
		});
		expect(bridge.library).not.toHaveBeenCalled();
		expect(dialog.showSaveDialog).not.toHaveBeenCalled();
	});

	test("opens no dialog for a career it does not list, a damaged one or one it could not read", async () => {
		const { invoke, dialog } = setup();
		expect(await invoke(careerChannels.export, ["missing"])).toEqual({
			ok: false,
			error: { code: "unknown-career", params: { id: "missing" } },
		});
		expect(await invoke(careerChannels.export, ["broken"])).toEqual({
			ok: false,
			error: { code: "career-damaged", params: {} },
		});
		expect(await invoke(careerChannels.export, ["offline"])).toEqual({
			ok: false,
			error: { code: "career-unreadable", params: { reason: "disk-error" } },
		});
		expect(dialog.showSaveDialog).not.toHaveBeenCalled();
	});
});

describe("importing a career (X2)", () => {
	test("imports the file the user chose", async () => {
		const { invoke, bridge, dialog, window } = setup();
		expect(await invoke(careerChannels.import)).toEqual({
			ok: true,
			canceled: false,
			id: "n1",
		});
		expect(dialog.showOpenDialog).toHaveBeenCalledExactlyOnceWith(window, {
			defaultPath: documents,
			filters: [{ name: "Rift Legends", extensions: ["rlcareer"] }],
			properties: ["openFile"],
		});
		expect(bridge.importCareer).toHaveBeenCalledExactlyOnceWith(
			"/home/ana/c1.rlcareer",
		);
	});

	test("ignores a path the renderer sends", async () => {
		const { invoke, bridge } = setup();
		await invoke(careerChannels.import, ["/etc/passwd"]);
		expect(bridge.importCareer).toHaveBeenCalledExactlyOnceWith(
			"/home/ana/c1.rlcareer",
		);
	});

	test("does nothing when the dialog is canceled", async () => {
		const { invoke, bridge } = setup({
			open: { canceled: true, filePaths: [] },
		});
		expect(await invoke(careerChannels.import)).toEqual({
			ok: true,
			canceled: true,
		});
		expect(bridge.importCareer).not.toHaveBeenCalled();
	});

	test("answers the core's refusal", async () => {
		const { invoke, bridge } = setup();
		const refusal = {
			ok: false,
			error: { code: "career-invalid", params: {} },
		};
		bridge.importCareer.mockResolvedValueOnce(refusal as never);
		expect(await invoke(careerChannels.import)).toEqual(refusal);
	});
});

test("rejects and logs both requests from another frame, with no dialog", async () => {
	const { invoke, bridge, dialog, warn } = setup();
	for (const [channel, args] of [
		[careerChannels.export, ["c1"]],
		[careerChannels.import, []],
	] as const) {
		await expect(
			invoke(channel, [...args], { id: "iframe" }),
		).rejects.toThrow();
	}
	expect(dialog.showSaveDialog).not.toHaveBeenCalled();
	expect(dialog.showOpenDialog).not.toHaveBeenCalled();
	expect(bridge.exportCareer).not.toHaveBeenCalled();
	expect(bridge.importCareer).not.toHaveBeenCalled();
	expect(warn).toHaveBeenCalledTimes(2);
});

test("removes its handlers when the window closes", () => {
	const { handlers, closed } = setup();
	expect([...handlers.keys()].sort()).toEqual([
		careerChannels.export,
		careerChannels.import,
	]);
	for (const listener of closed) listener();
	expect(handlers.size).toBe(0);
});

describe("the suggested file name", () => {
	test.each([
		["Mi carrera", "Mi carrera.rlcareer"],
		['a/b\\c:d*e?f"g<h>i|j', "a_b_c_d_e_f_g_h_i_j.rlcareer"],
		["tab\there", "tab_here.rlcareer"],
		["  dots and spaces. . ", "dots and spaces.rlcareer"],
		["..", "Rift Legends.rlcareer"],
		["", "Rift Legends.rlcareer"],
	])("names %j as %j", (name, file) => {
		expect(exportFileName(name)).toBe(file);
	});
});
