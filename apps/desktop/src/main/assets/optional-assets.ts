import { dirname } from "node:path";
import { anyPhotoSchema } from "@rift-legends/contracts/real-photos";
import { withHead } from "../../shared/photo-head";
import { cachePath } from "./disk";
import {
	readLeagueEntries,
	readTeamEntries,
	syncLeagueLogos,
	syncTeamLogos,
	type TeamLogoSource,
} from "./logos";
import { paceOf } from "./paced-downloads";
import { readPlayerPhotos, syncPlayerPhotos } from "./photos";
import { readSounds, type SoundSource, syncSounds } from "./sounds";
import { acquireSyncLock } from "./sync-lock";
import type { AssetTransport } from "./transport";

export type OptionalAssetSources = {
	logos?: readonly (Omit<TeamLogoSource, "id"> & { team: string })[];
	photos?: readonly unknown[];
	leagueLogos?: readonly TeamLogoSource[];
	/** Official draft sounds (#472); main passes `championSelectSounds`. */
	sounds?: readonly SoundSource[];
};

// A replacement at the same path must also change the renderer's img src.
const toUrls = (
	entries: ReadonlyMap<string, { path: string; sha256: string }>,
	scheme: string,
) =>
	Object.fromEntries(
		[...entries].map(([id, { path, sha256 }]) => [
			id,
			`rift-asset://${scheme}/${path}?v=${sha256}`,
		]),
	);

/** Team and league logos and player photos: optional, never block the catalog. */
export function createOptionalAssets(
	userData: string,
	transport: AssetTransport,
	{
		logos = [],
		photos = [],
		leagueLogos = [],
		sounds = [],
	}: OptionalAssetSources,
) {
	let syncingLogos: Promise<void> | undefined;
	let syncingPhotos: Promise<void> | undefined;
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

	const photoRoot = async () =>
		dirname(await cachePath(userData, "assets/photos/manifest.json", true));

	/** Untrusted snapshot rows; the ones that are not a photo are skipped. */
	const photoRows = photos.flatMap((photo) => {
		const parsed = anyPhotoSchema.safeParse(photo);
		return parsed.success ? [parsed.data] : [];
	});
	/** Where the head is, by the bytes it was measured on (#2066). */
	const measured = new Map(photoRows.map((photo) => [photo.sha256, photo]));

	/** An id listed twice is skipped altogether, even before the first sync. */
	const sources = photoRows.map(({ player, url, sha256, size, mime }) => ({
		id: player,
		...{ url, sha256, size, mime },
	}));
	const counts = new Map<string, number>();
	for (const { id } of sources) counts.set(id, (counts.get(id) ?? 0) + 1);
	const uniquePhotos = sources.filter(({ id }) => counts.get(id) === 1);

	/** Ends the wait of the photos that are downloaded one by one (#2220). */
	let waiting = new AbortController();
	const tellPhotos = () => {
		for (const listener of photoListeners) listener();
	};

	async function syncPhotos(): Promise<void> {
		waiting = new AbortController();
		const { signal } = waiting;
		const root = await photoRoot();
		const release = await acquireSyncLock(root);
		try {
			await syncPlayerPhotos(root, uniquePhotos, transport, {
				...paceOf(signal),
				landed: tellPhotos,
			});
		} finally {
			await release();
			tellPhotos();
		}
	}

	const assets = {
		/** Photos of the snapshot (untrusted input); failures are per photo. */
		syncPlayerPhotos: syncPhotos,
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
				// The renderer may already be showing the previous manifest.
				for (const listener of logoListeners) listener();
			}
		},
		/** Team id to `rift-asset://` URL of every verified logo on disk. */
		async getTeamLogos(): Promise<Record<string, string>> {
			return toUrls(await readTeamEntries(await logoRoot()), "logos");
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
			return toUrls(await readLeagueEntries(await leagueLogoRoot()), "leagues");
		},
		/** Notifies when team or league logos land. */
		subscribeTeamLogos(listener: () => void): () => void {
			logoListeners.add(listener);
			return () => logoListeners.delete(listener);
		},
		/**
		 * Player id to `rift-asset://` URL of every verified photo on disk, with
		 * where the head is in it.
		 */
		async getPlayerPhotos(): Promise<Record<string, string>> {
			const photos = await readPlayerPhotos(await photoRoot());
			for (const id of photos.keys())
				if (counts.get(id) !== 1) photos.delete(id);
			return Object.fromEntries(
				[...photos].map(([id, { path, sha256 }]) => [
					id,
					withHead(
						`rift-asset://photos/${path}?v=${sha256}`,
						measured.get(sha256)?.head,
						"credit" in (measured.get(sha256) ?? {}),
					),
				]),
			);
		},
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
		/**
		 * Settles once no logo, photo or sound download of this cache runs; the
		 * photos that wait their turn are left for the next sync.
		 */
		async idle(): Promise<void> {
			waiting.abort();
			await Promise.all([
				syncingLogos,
				syncingLeagueLogos,
				syncingSounds,
				syncingPhotos,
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
			// Same for the photos: read again when they land.
			if (photos.length && !syncingPhotos) {
				syncingPhotos = assets
					.syncPlayerPhotos()
					.catch(() => undefined)
					.finally(() => {
						syncingPhotos = undefined;
					});
			}
		},
	};
	return assets;
}
