import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type {
	AssetProgress,
	CachedItems,
	ChampionCatalog,
} from "@rift-legends/contracts";
import { type CacheStatus, synchronizeCatalog } from "./catalog-sync";
import { cachePath, diskFailure } from "./disk";
import { emptyFolder, folderSize } from "./disk-usage";
import { cachedItems, wantedItemIds } from "./items";
import { type MinimapUpscale, upscaleHere } from "./minimap-cache";
import {
	createOptionalAssets,
	type OptionalAssetSources,
} from "./optional-assets";
import { keepCatalogOnly, readActiveLocation } from "./store";
import { acquireSyncLock } from "./sync-lock";
import { type AssetTransport, httpsTransport } from "./transport";

const reasonOf = (error: unknown, fallback: string) =>
	error instanceof Error ? error.message : fallback;

/** A failed sync; the disk's reason, if it was to blame, is public (#1364). */
function syncFailed(error: unknown): CacheStatus {
	const disk = diskFailure(error);
	return {
		state: "error",
		reason: reasonOf(error, "Asset synchronization failed"),
		...(disk && { disk }),
	};
}

export function createAssetCache(
	userData: string,
	{
		transport = httpsTransport,
		upscale = upscaleHere,
		itemBuilds,
		...sources
	}: {
		transport?: AssetTransport;
		upscale?: MinimapUpscale;
		/** `item-builds.json` (untrusted): which real items to cache (#1527). */
		itemBuilds?: unknown;
	} & OptionalAssetSources = {},
) {
	let status: CacheStatus = { state: "missing" };
	let champions: ChampionCatalog | null = null;
	let running: Promise<CacheStatus> | undefined;
	const listeners = new Set<(progress: AssetProgress) => void>();
	const optional = createOptionalAssets(userData, transport, sources);
	const root = join(userData, "assets");
	const itemIds = wantedItemIds(itemBuilds);

	function reportProgress(progress: AssetProgress) {
		status = { state: "syncing", progress };
		for (const listener of listeners) listener(progress);
	}

	return {
		syncPlayerPhotos: optional.syncPlayerPhotos,
		syncTeamLogos: optional.syncTeamLogos,
		getTeamLogos: optional.getTeamLogos,
		syncLeagueLogos: optional.syncLeagueLogos,
		getLeagueLogos: optional.getLeagueLogos,
		subscribeTeamLogos: optional.subscribeTeamLogos,
		getPlayerPhotos: optional.getPlayerPhotos,
		getStaffPhotos: optional.getStaffPhotos,
		syncSounds: optional.syncSounds,
		getSounds: optional.getSounds,
		subscribePlayerPhotos: optional.subscribePlayerPhotos,
		getStatus: (): CacheStatus => status,
		getChampions: (): ChampionCatalog | null => champions,
		/** The active patch's real items (#1527); empty without them. */
		async getItems(): Promise<CachedItems> {
			try {
				const location = await readActiveLocation(
					await cachePath(userData, "assets/cdragon/current.json"),
				);
				return location
					? await cachedItems(join(root, "cdragon", location.folder))
					: {};
			} catch {
				return {};
			}
		},
		/** Bytes on disk under userData/assets (plan 32, C2); null if unreadable. */
		size: (): Promise<number | null> => folderSize(root).catch(() => null),
		/**
		 * Deletes the cache but the champion catalog (plan 32, C3; #748) once no
		 * download runs and the sync lock is free. A sync asked for meanwhile
		 * waits for it. The kept catalog leaves the cache ready but incomplete.
		 */
		async clear(): Promise<CacheStatus> {
			do {
				while (running) await running;
				await optional.idle();
			} while (running);
			running = (async (): Promise<CacheStatus> => {
				// The lock lives in the folder: a fresh profile has none yet.
				await mkdir(root, { recursive: true });
				const release = await acquireSyncLock(root);
				let kept: Awaited<ReturnType<typeof keepCatalogOnly>>;
				try {
					kept = await keepCatalogOnly(join(root, "cdragon"));
					await emptyFolder(root, kept ? ["cdragon"] : []);
				} finally {
					await release();
				}
				champions = kept?.catalog ?? null;
				return kept
					? { state: "ready", version: kept.version, incomplete: true }
					: { state: "missing" };
			})()
				// Its disk reason would read as a failed download: it is not public.
				.catch(
					(error): CacheStatus => ({
						state: "error",
						reason: reasonOf(error, "Asset cache clear failed"),
					}),
				)
				.then((result) => {
					status = result;
					running = undefined;
					return result;
				});
			return running;
		},
		subscribe(listener: (progress: AssetProgress) => void): () => void {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		sync(startup = false): Promise<CacheStatus> {
			if (running) return running;
			running = (async (): Promise<CacheStatus> => {
				const soundsMissing = (await optional.missingSounds()) > 0;
				let offline = false;
				const result = await synchronizeCatalog({
					userData,
					transport,
					upscale,
					startup,
					soundsMissing,
					itemIds,
					setChampions: (catalog) => {
						champions = catalog;
					},
					reportProgress,
					onOffline: () => {
						offline = true;
					},
				}).catch(syncFailed);
				if (result.state !== "ready") return result;
				// The official sounds are part of the cache (#555); the other
				// optional assets (logos, photos) are best effort and never wait.
				// Without network the sounds would only add another timeout (#733).
				if (soundsMissing && !offline)
					await optional
						.syncSounds((completed, total) =>
							reportProgress({ completed, total, incomplete: true }),
						)
						.catch(() => undefined);
				optional.startSyncs();
				const incomplete =
					result.incomplete || (await optional.missingSounds()) > 0;
				return incomplete
					? { state: "ready", version: result.version, incomplete: true }
					: { state: "ready", version: result.version };
			})().then((result) => {
				status = result;
				running = undefined;
				return result;
			});
			reportProgress({ completed: 0, total: 0 });
			return running;
		},
	};
}
