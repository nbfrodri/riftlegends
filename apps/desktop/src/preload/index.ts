import { contextBridge, type IpcRendererEvent, ipcRenderer } from "electron";
import {
	pingChannel,
	type RiftLegendsAPI,
	systemLocaleChannel,
	windowChannels,
} from "../shared/bridge";
import { createAssetsApi } from "./assets";
import { createCareersApi } from "./careers";
import { createCoreApi } from "./core";
import { createSettingsApi } from "./settings";

contextBridge.exposeInMainWorld("riftlegends", {
	ping: () => ipcRenderer.invoke(pingChannel),
	systemLocale: () => ipcRenderer.invoke(systemLocaleChannel),
	core: createCoreApi(ipcRenderer),
	careers: createCareersApi(ipcRenderer),
	assets: createAssetsApi(ipcRenderer),
	settings: createSettingsApi(ipcRenderer),
	window: {
		minimize: () => ipcRenderer.invoke(windowChannels.minimize),
		toggleMaximize: () => ipcRenderer.invoke(windowChannels.toggleMaximize),
		close: () => ipcRenderer.invoke(windowChannels.close),
		isMaximized: () => ipcRenderer.invoke(windowChannels.isMaximized),
		canMinimize: () => ipcRenderer.invoke(windowChannels.canMinimize),
		onMaximizedChange: (listener) => {
			const notify = (_event: IpcRendererEvent, maximized: boolean) =>
				listener(maximized);
			ipcRenderer.on(windowChannels.maximizedChange, notify);
			return () => {
				ipcRenderer.off(windowChannels.maximizedChange, notify);
			};
		},
	},
} satisfies RiftLegendsAPI);
