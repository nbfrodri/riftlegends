import { join } from "node:path";
import { type CoreError, careerId } from "@rift-legends/contracts";
import type { BrowserWindow, Dialog, IpcMain } from "electron";
import { careerChannels } from "../shared/bridge";
import type { CoreBridge } from "./core-bridge";

// «Exportar» and «Importar» (plan 28, #810): main opens its native dialogs
// and hands the chosen path to the core, which checks the file. The renderer
// names a career by its id and never sends a path.

type Window = Pick<BrowserWindow, "once"> & {
	webContents: Pick<BrowserWindow["webContents"], "mainFrame">;
};

type Failure = { ok: false; error: CoreError };

const filters = [{ name: "Rift Legends", extensions: ["rlcareer"] }];

const refuse = (
	code: CoreError["code"],
	params: CoreError["params"] = {},
): Failure => ({ ok: false, error: { code, params } });

/**
 * The file name the save dialog suggests for a career: characters that no
 * system allows in a name become `_`, and a name with nothing left is the
 * game's.
 */
export const exportFileName = (name: string) => {
	const safe = name
		.replace(/[<>:"/\\|?*\p{Cc}]/gu, "_")
		.trim()
		.replace(/[. ]+$/, "");
	return `${safe || "Rift Legends"}.rlcareer`;
};

export function registerCareerFiles(
	window: Window,
	ipc: Pick<IpcMain, "handle" | "removeHandler">,
	{
		bridge,
		dialog,
		documents,
		warn = console.warn,
	}: {
		bridge: Pick<CoreBridge, "library" | "exportCareer" | "importCareer">;
		dialog: Pick<Dialog, "showSaveDialog" | "showOpenDialog">;
		/** The folder the dialogs start in. */
		documents: string;
		warn?: (message: string) => void;
	},
) {
	const fromMainFrame = (channel: string, senderFrame: unknown) => {
		if (senderFrame !== window.webContents.mainFrame) {
			warn(`Rejected ${channel} from a frame other than the main one`);
			throw new Error(`${channel} requires the main frame`);
		}
	};

	/** The career to export as the core lists it, or why there is none. */
	const listed = async (id: string) => {
		const result = await bridge.library(JSON.stringify({ action: "list" }));
		if (!result.ok) return result;
		if (!("careers" in result)) throw new Error("The core listed no careers");
		const career = result.careers.find((entry) => entry.id === id);
		if (!career) return refuse("unknown-career", { id });
		if (career.status === "damaged") return refuse("career-damaged");
		if (career.status === "unreadable")
			return refuse("career-unreadable", { reason: career.reason });
		return career;
	};

	ipc.handle(careerChannels.export, async (event, id: unknown) => {
		fromMainFrame(careerChannels.export, event.senderFrame);
		if (!careerId.safeParse(id).success)
			return refuse("invalid-command", { path: "id" });
		const career = await listed(id as string);
		if ("ok" in career) return career;
		const { canceled, filePath } = await dialog.showSaveDialog(
			window as BrowserWindow,
			{
				defaultPath: join(documents, exportFileName(career.name)),
				filters,
				properties: ["showOverwriteConfirmation"],
			},
		);
		if (canceled || !filePath) return { ok: true, canceled: true };
		const result = await bridge.exportCareer(career.id, filePath);
		return result.ok ? { ok: true, canceled: false } : result;
	});

	// Whatever the renderer sends with it, the path comes from the dialog.
	ipc.handle(careerChannels.import, async (event) => {
		fromMainFrame(careerChannels.import, event.senderFrame);
		const { canceled, filePaths } = await dialog.showOpenDialog(
			window as BrowserWindow,
			{ defaultPath: documents, filters, properties: ["openFile"] },
		);
		const [path] = filePaths;
		if (canceled || !path) return { ok: true, canceled: true };
		const result = await bridge.importCareer(path);
		if (!result.ok) return result;
		if (!("id" in result)) throw new Error("The core imported no career");
		return { ok: true, canceled: false, id: result.id };
	});

	window.once("closed", () => {
		ipc.removeHandler(careerChannels.export);
		ipc.removeHandler(careerChannels.import);
	});
}
