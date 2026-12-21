import { type AssetStatus, assetRequestArgs } from "@rift-legends/contracts";
import type { BrowserWindow, IpcMain } from "electron";
import { assetChannels } from "../../shared/bridge";
import type { createAssetCache } from "./cache";

type Cache = ReturnType<typeof createAssetCache>;

function publicStatus(status: ReturnType<Cache["getStatus"]>): AssetStatus {
	if (status.state !== "error") return status;
	// Filesystem and transport error details can contain local paths.
	return status.disk
		? { state: "error", disk: status.disk }
		: { state: "error" };
}

export function registerAssetIpc(
	window: BrowserWindow,
	ipc: Pick<IpcMain, "handle" | "removeHandler">,
	cache: Cache,
) {
	const { webContents } = window;
	for (const [channel, handle] of [
		[assetChannels.status, () => publicStatus(cache.getStatus())],
		[assetChannels.sync, () => cache.sync().then(publicStatus)],
		[assetChannels.champions, () => cache.getChampions()],
		[assetChannels.items, () => cache.getItems()],
		[assetChannels.teamLogos, () => cache.getTeamLogos()],
		[assetChannels.playerPhotos, () => cache.getPlayerPhotos()],
		[assetChannels.staffPhotos, () => cache.getStaffPhotos()],
		[assetChannels.leagueLogos, () => cache.getLeagueLogos()],
		[assetChannels.sounds, () => cache.getSounds()],
		[assetChannels.size, () => cache.size()],
		[assetChannels.clear, () => cache.clear().then(publicStatus)],
	] as const) {
		ipc.handle(channel, (event, ...args: unknown[]) => {
			if (!event.senderFrame || event.senderFrame !== webContents.mainFrame) {
				throw new Error(`${channel} requires the main frame`);
			}
			if (!assetRequestArgs.safeParse(args).success) {
				throw new Error(`${channel} takes no arguments`);
			}
			return handle();
		});
	}

	const stop = cache.subscribe((progress) => {
		if (!webContents.isDestroyed()) {
			webContents.send(assetChannels.progress, progress);
		}
	});
	const stopLogos = cache.subscribeTeamLogos(() => {
		if (!webContents.isDestroyed()) {
			webContents.send(assetChannels.teamLogosChanged);
		}
	});
	const stopPhotos = cache.subscribePlayerPhotos(() => {
		if (!webContents.isDestroyed()) {
			webContents.send(assetChannels.playerPhotosChanged);
		}
	});
	window.once("closed", () => {
		stop();
		stopLogos();
		stopPhotos();
		ipc.removeHandler(assetChannels.status);
		ipc.removeHandler(assetChannels.sync);
		ipc.removeHandler(assetChannels.champions);
		ipc.removeHandler(assetChannels.items);
		ipc.removeHandler(assetChannels.teamLogos);
		ipc.removeHandler(assetChannels.playerPhotos);
		ipc.removeHandler(assetChannels.staffPhotos);
		ipc.removeHandler(assetChannels.leagueLogos);
		ipc.removeHandler(assetChannels.sounds);
		ipc.removeHandler(assetChannels.size);
		ipc.removeHandler(assetChannels.clear);
	});
}
