import type { DisplaySettings } from "@rift-legends/contracts";
import type { IpcRenderer, IpcRendererEvent } from "electron";
import { type SettingsApi, settingsChannels } from "../shared/bridge";

export const createSettingsApi = (
	ipc: Pick<IpcRenderer, "invoke" | "on" | "off">,
): SettingsApi => ({
	get: () => ipc.invoke(settingsChannels.get),
	set: (patch) => ipc.invoke(settingsChannels.set, patch),
	reset: () => ipc.invoke(settingsChannels.reset),
	subscribe(listener) {
		const notify = (_event: IpcRendererEvent, settings: DisplaySettings) =>
			listener(settings);
		ipc.on(settingsChannels.changed, notify);
		return () => {
			ipc.off(settingsChannels.changed, notify);
		};
	},
});
