import { dirname } from "node:path";
import {
	realPhotoSchema,
	staffPhotoSchema,
} from "@rift-legends/contracts/real-photos";
import { cachePath } from "./disk";
import {
	readLeagueLogos,
	readTeamLogos,
	syncLeagueLogos,
	syncTeamLogos,
	type TeamLogoSource,
} from "./logos";
import { playerCache, staffCache } from "./photos";
import { readSounds, type SoundSource, syncSounds } from "./sounds";
import { acquireSyncLock } from "./sync-lock";
import type { AssetTransport } from "./transport";

export type OptionalAssetSources = {
	logos?: readonly (Omit<TeamLogoSource, "id"> & { team: string })[];
	photos?: readonly unknown[];
	staffPhotos?: readonly unknown[];
	leagueLogos?: readonly TeamLogoSource[];
	/** Official draft sounds (#472); main passes `championSelectSounds`. */
	sounds?: readonly SoundSource[];
};

const toUrls = (paths: Record<string, string>, scheme: string) =>
	Object.fromEntries(
		Object.entries(paths).map(([id, path]) => [
			id,
			`rift-asset://${scheme}/${path}`,
		]),
	);

/** Logos and photos are optional and never block the catalog. */
export function createOptionalAssets(
	userData: string,
	transport: AssetTransport,
	{
		logos = [],
		photos = [],
		staffPhotos = [],
		leagueLogos = [],
		sounds = [],
	}: OptionalAssetSources,
) {
	let syncingLogos: Promise<void> | undefined;
	let syncingLeagueLogos: Promise<void> | undefined;
	let syncingSounds: Promise<void> | undefined;
	const logoListeners = new Set<() => void>();
	const photoListeners = new Set<() => void>();

	const logoRoot = async () =>
		dirname(await cachePath(userData, "assets/logos/manifest.json", true));

	const leagueLogoRoot = async () =>
		dirname(await cachePath(userData, "assets/leagues/manifest.json", true));

	const soundRoot = async () =>
		dirname(await cachePath(userData, "assets/sounds/manifest.json", true));

	function photoCollection(
		folder: "photos" | "staff-photos",
		rows: readonly unknown[],
	) {
		const [cache, schema] =
			folder === "photos"
				? [playerCache, realPhotoSchema]
				: [staffCache, staffPhotoSchema];
		const photoRoot = async () =>
			dirname(
				await cachePath(userData, `assets/${folder}/manifest.json`, true),
			);
		let running: Promise<void> | undefined;
		/** Untrusted snapshot rows; an id listed twice is skipped altogether. */
		async function sync(): Promise<void> {
			const sources = rows.flatMap((photo) => {
				const parsed = schema.safeParse(photo);
				if (!parsed.success) return [];
				const source = parsed.data;
				return [
					{ id: "staff" in source ? source.staff : source.player, ...source },
				];
			});
			const counts = new Map<string, number>();
			for (const { id } of sources) counts.set(id, (counts.get(id) ?? 0) + 1);
			const root = await photoRoot();
			const release = await acquireSyncLock(root);
			try {
				await cache.sync(
					root,
					sources.filter(({ id }) => counts.get(id) === 1),
					transport,
				);
			} finally {
				await release();
				for (const listener of photoListeners) listener();
			}
		}
		return {
			sync,
			start() {
				if (rows.length && !running)
					running = sync()
						.catch(() => undefined)
						.finally(() => {
							running = undefined;
						});
			},
			idle: () => running,
			async urls(): Promise<Record<string, string>> {
				if (folder === "staff-photos" && !rows.length) return {};
				await running;
				return toUrls(await cache.readPaths(await photoRoot()), folder);
			},
		};
	}

	const players = photoCollection("photos", photos);
	const staff = photoCollection("staff-photos", staffPhotos);
	const assets = {
		/** Photos of the snapshot (untrusted input); failures are per photo. */
		syncPlayerPhotos: players.sync,
		/** Logos of the given teams (untrusted snapshot input); failures are per logo. */
		async syncTeamLogos(
			sources: readonly TeamLogoSource[],
		): Promise<{ failed: string[] }> {
			const root = await logoRoot();
			const release = await acquireSyncLock(dirname(root));
			try {
				return await syncTeamLogos(root, sources, transport);
			} finally {
				await release();
				// The renderer read the map when the cache turned ready, before this ran.
				for (const listener of logoListeners) listener();
			}
		},
		/** Team id to `rift-asset://` URL of every verified logo on disk. */
		async getTeamLogos(): Promise<Record<string, string>> {
			await syncingLogos;
			return toUrls(await readTeamLogos(await logoRoot()), "logos");
		},
		/** League logos (untrusted snapshot input); failures are per logo. */
		async syncLeagueLogos(
			sources: readonly TeamLogoSource[],
		): Promise<{ failed: string[] }> {
			const root = await leagueLogoRoot();
			const release = await acquireSyncLock(root);
			try {
				return await syncLeagueLogos(root, sources, transport);
			} finally {
				await release();
				for (const listener of logoListeners) listener();
			}
		},
		/** League or event id to `rift-asset://` URL of every verified logo. */
		async getLeagueLogos(): Promise<Record<string, string>> {
			await syncingLeagueLogos;
			return toUrls(await readLeagueLogos(await leagueLogoRoot()), "leagues");
		},
		/** Notifies when team or league logos land. */
		subscribeTeamLogos(listener: () => void): () => void {
			logoListeners.add(listener);
			return () => logoListeners.delete(listener);
		},
		getPlayerPhotos: players.urls,
		getStaffPhotos: staff.urls,
		subscribePlayerPhotos(listener: () => void): () => void {
			photoListeners.add(listener);
			return () => photoListeners.delete(listener);
		},
		/** Official sounds; failures are per sound and leave the fallback. */
		async syncSounds(
			progress?: (completed: number, total: number) => void,
		): Promise<void> {
			const root = await soundRoot();
			const release = await acquireSyncLock(root);
			try {
				await syncSounds(root, sounds, transport, progress);
			} finally {
				await release();
			}
		},
		/** How many official sounds are not (verified) on disk yet. */
		async missingSounds(): Promise<number> {
			if (!sounds.length) return 0;
			// Looks only: a fresh profile keeps no empty sounds folder.
			const root = dirname(
				await cachePath(userData, "assets/sounds/manifest.json"),
			);
			const present = await readSounds(root, sounds);
			return sounds.filter(({ id }) => !present[id]).length;
		},
		/** The verified sound bytes on disk, by sound id. */
		async getSounds() {
			await syncingSounds;
			return readSounds(await soundRoot(), sounds);
		},
		/** Settles once no logo, photo or sound download of this cache runs. */
		async idle(): Promise<void> {
			await Promise.all([
				syncingLogos,
				syncingLeagueLogos,
				syncingSounds,
				players.idle(),
				staff.idle(),
			]);
		},
		/** Starts the configured downloads once the champion catalog is ready. */
		startSyncs(): void {
			if (logos.length && !syncingLogos) {
				const sources = logos.map(({ team, ...source }) => ({
					...source,
					id: team,
				}));
				syncingLogos = assets
					.syncTeamLogos(sources)
					.then(
						() => undefined,
						() => undefined,
					)
					.finally(() => {
						syncingLogos = undefined;
					});
			}
			if (leagueLogos.length && !syncingLeagueLogos) {
				syncingLeagueLogos = assets
					.syncLeagueLogos(leagueLogos)
					.then(
						() => undefined,
						() => undefined,
					)
					.finally(() => {
						syncingLeagueLogos = undefined;
					});
			}
			if (sounds.length && !syncingSounds) {
				syncingSounds = assets
					.syncSounds()
					.catch(() => undefined)
					.finally(() => {
						syncingSounds = undefined;
					});
			}
			players.start();
			staff.start();
		},
	};
	return assets;
}
