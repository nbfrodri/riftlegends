import type { IpcRenderer } from "electron";
import { type CareersApi, careerChannels } from "../shared/bridge";

/**
 * The career library for the renderer. Requests travel as JSON text, like the
 * core's, and carry only ids: main and the core decide every path (plan 28).
 */
export const createCareersApi = (
	ipc: Pick<IpcRenderer, "invoke">,
): CareersApi => ({
	list: () =>
		ipc.invoke(careerChannels.library, JSON.stringify({ action: "list" })),
	remove: (id) =>
		ipc.invoke(
			careerChannels.library,
			JSON.stringify({ action: "remove", id }),
		),
	backups: (id) =>
		ipc.invoke(
			careerChannels.library,
			JSON.stringify({ action: "backups", id }),
		),
	check: (id) =>
		ipc.invoke(careerChannels.library, JSON.stringify({ action: "check", id })),
	restore: (id, copy) =>
		ipc.invoke(
			careerChannels.library,
			JSON.stringify({ action: "restore", id, copy }),
		),
	// Main opens the dialog and only main knows the path (#810).
	export: (id) => ipc.invoke(careerChannels.export, id),
	import: () => ipc.invoke(careerChannels.import),
});
