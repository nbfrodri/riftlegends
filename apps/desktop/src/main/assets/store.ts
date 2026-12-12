import { readdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
	type ChampionCatalog,
	type LocalizedChampionAsset,
	localizedChampionCatalogSchema,
} from "@rift-legends/contracts";
import { minimapPath, riftElements } from "../../shared/rift-elements";
import {
	type AssetFile,
	type ChampionLocale,
	catalogPath,
	championDataFile,
	championSummaryFile,
	communityFiles,
	isRecord,
	isVersion,
	maxCatalogBytes,
	maxChampionDataBytes,
	maxImageBytes,
	maxMinimapBytes,
	mergeChampionCatalogs,
	minimapFiles,
	parseChampionSummary,
	portraitFile,
	splashFile,
	splashPath,
	tileFile,
	tilePath,
	ultFile,
	ultPath,
} from "./catalog";
import {
	cachePath,
	type Digest,
	isDigest,
	matches,
	readJson,
	statIfPresent,
	syncDirectory,
	writeJson,
} from "./disk";
import { downloadFile } from "./download";
import { downloadMinimaps, type MinimapUpscale } from "./minimap-cache";
import {
	AssetHttpError,
	type AssetTransport,
	NetworkUnavailable,
} from "./transport";

type Progress = (completed: number, total: number) => void;
// Room for an icon and a tile per champion, up to maxAssetChampions.
const manifestLimit = 512 * 1024;
const locales = ["en", "es"] as const;
/** `minimap` in the manifest: 2 since the minimaps are enlarged (#1310). */
const minimapGeneration = 2;

interface VerifiedCatalog {
	damaged: Set<string>;
	catalog: ChampionCatalog;
	/** False for a cache made before champion tiles (#367). */
	tiles: boolean;
	/** False for a cache made before landscape splashes (#494). */
	splashes: boolean;
	/** False for a cache made before the match minimap (#876, #1013). */
	minimap: boolean;
	/** False for a cache made before the ultimate icons (#1183). */
	ults: boolean;
}

async function verifyCatalog(
	root: string,
	version: string,
): Promise<VerifiedCatalog | undefined> {
	if (!(await statIfPresent(root))?.isDirectory()) return undefined;
	const manifest = await readJson(
		await cachePath(root, "manifest.json"),
		manifestLimit,
	);
	if (
		!isRecord(manifest) ||
		manifest.version !== version ||
		!isRecord(manifest.files)
	)
		return undefined;
	const digests = manifest.files;
	async function verifyFile(path: string, limit: number) {
		const digest = digests[path];
		return (
			isDigest(digest) &&
			(await matches(await cachePath(root, path), digest, limit))
		);
	}
	async function readLocale(locale: ChampionLocale) {
		const path = catalogPath(locale);
		if (!(await verifyFile(path, maxCatalogBytes)))
			throw new Error("Invalid cached catalog digest");
		return localizedChampionCatalogSchema.parse(
			await readJson(await cachePath(root, path), maxCatalogBytes),
		);
	}
	const english = await readLocale("en");
	const spanish = await readLocale("es");
	const catalog = mergeChampionCatalogs(english, spanish);
	const required = [
		...communityFiles,
		...english.map((champion) => portraitFile(version, champion)),
	];
	// A champion's tile and splash are optional: the UI falls back to its icon.
	const limits = new Map([
		...locales.map((locale) => [catalogPath(locale), maxCatalogBytes] as const),
		...required.map(({ path, limit }) => [path, limit] as const),
		...english.map((champion) => [tilePath(champion), maxImageBytes] as const),
		...english.map(
			(champion) => [splashPath(champion), maxImageBytes] as const,
		),
		...english.map((champion) => [ultPath(champion), maxImageBytes] as const),
		// Optional too (#876): the match map draws its own ground without it.
		...[undefined, ...riftElements].map(
			(element) => [minimapPath(element), maxMinimapBytes] as const,
		),
	]);
	// A cleared cache (#748) keeps only the catalog: its images are downloaded again.
	const images = manifest.images !== false;
	if (images && required.some(({ path }) => !Object.hasOwn(digests, path)))
		return undefined;
	const mandatory = new Set([
		...locales.map(catalogPath),
		...required.map(({ path }) => path),
	]);
	const damaged = new Set<string>();
	for (const path of Object.keys(digests)) {
		const limit = limits.get(path);
		if (!limit) return undefined;
		if (await verifyFile(path, limit)) continue;
		if (mandatory.has(path)) return undefined;
		damaged.add(path);
	}
	return {
		damaged,
		catalog,
		tiles: manifest.tiles === true,
		splashes: manifest.splashes === true,
		minimap: manifest.minimap === minimapGeneration,
		ults: manifest.ults === true,
	};
}

export async function readActiveLocation(pointer: string) {
	const current = await readJson(pointer, 256);
	if (!isRecord(current) || !isVersion(current.version)) return undefined;
	const version = current.version;
	const installed = await statIfPresent(join(dirname(pointer), version));
	const folder = installed ? version : `${version}.previous`;
	if (
		!(
			installed ?? (await statIfPresent(join(dirname(pointer), folder)))
		)?.isDirectory()
	)
		return undefined;
	return { version, folder };
}

export async function activeCatalog(root: string) {
	try {
		const location = await readActiveLocation(
			await cachePath(root, "current.json"),
		);
		if (!location) return undefined;
		const { version, folder } = location;
		const verified = await verifyCatalog(join(root, folder), version);
		// Keep the manifest entry for repair, but never serve damaged bytes.
		for (const path of verified?.damaged ?? [])
			await rm(await cachePath(join(root, folder), path), { force: true });
		return verified && { version, folder, ...verified };
	} catch {
		// The active cache can be absent, unreadable, or damaged on disk.
		return undefined;
	}
}

/**
 * Keeps only the active champion catalog (plan 32, C3; #748). The manifest
 * lists its two JSON files and says the images are gone, so the cache reads as
 * incomplete: offline the app opens with its fallback art, online the next
 * sync downloads the rest. Undefined, and nothing deleted, without a valid one.
 */
export async function keepCatalogOnly(root: string) {
	const active = await activeCatalog(root);
	if (!active) return undefined;
	const { version, catalog, folder } = active;
	const target = join(root, folder);
	const manifestPath = await cachePath(target, "manifest.json");
	const manifest = await readJson(manifestPath, manifestLimit);
	if (!isRecord(manifest) || !isRecord(manifest.files)) return undefined;
	const digests = manifest.files;
	const files = Object.fromEntries(
		locales.map((locale) => [
			catalogPath(locale),
			digests[catalogPath(locale)],
		]),
	);
	// The manifest goes first: a crash later only leaves unlisted files behind.
	await writeJson(manifestPath, { version, images: false, files });
	await syncDirectory(target);
	await removeAllBut(target, ["catalog", "manifest.json"]);
	await removeAllBut(
		join(target, "catalog"),
		locales.map((l) => `${l}.json`),
	);
	await removeAllBut(root, [folder, "current.json"]);
	return { version, catalog };
}

async function removeAllBut(folder: string, keep: readonly string[]) {
	for (const entry of await readdir(folder))
		if (!keep.includes(entry))
			await rm(join(folder, entry), { recursive: true, force: true });
}

/**
 * Downloads again the optional files of the active version that failed
 * verification (#1360), with the rules of a first download: one the server no
 * longer has (404) leaves the manifest; any other failure is thrown before the
 * manifest changes, so the next sync tries again.
 */
async function repairOptional(
	target: string,
	version: string,
	{ catalog, damaged }: VerifiedCatalog,
	transport: AssetTransport,
	upscale: MinimapUpscale,
) {
	const path = await cachePath(target, "manifest.json");
	const manifest = await readJson(path, manifestLimit);
	if (!isRecord(manifest) || !isRecord(manifest.files))
		throw new Error("Invalid manifest");
	const files = Object.fromEntries(
		Object.entries(manifest.files).filter(([file]) => !damaged.has(file)),
	);
	try {
		for (const champion of catalog) {
			const art = (
				[
					[tilePath(champion), tileFile],
					[splashPath(champion), splashFile],
					[ultPath(champion), ultFile],
				] as const
			).filter(([file]) => damaged.has(file));
			if (!art.length) continue;
			const data = championDataFile(version, champion);
			const json =
				(await downloadFile(target, data, transport).catch(missing)) &&
				(await readJson(
					await cachePath(target, data.path),
					maxChampionDataBytes,
				));
			for (const [file, artFile] of art) {
				const source = artFile(version, champion, json);
				// The R icon is lenient, as when it is first downloaded (#1183).
				const digest =
					file === ultPath(champion)
						? await downloadOptional(target, source, transport)
						: source &&
							(await downloadFile(target, source, transport).catch(missing));
				if (digest) files[file] = digest;
			}
		}
		const maps = minimapFiles(version).filter(({ path }) => damaged.has(path));
		if (maps.length)
			Object.assign(
				files,
				await downloadMinimaps(
					target,
					version,
					transport,
					upscale,
					undefined,
					maps,
				),
			);
	} finally {
		await rm(join(target, "upstream"), { recursive: true, force: true });
	}
	await writeJson(path, { ...manifest, files });
	await syncDirectory(target);
}

export async function prepareVersion(
	root: string,
	version: string,
	transport: AssetTransport,
	progress: Progress,
	upscale: MinimapUpscale,
): Promise<ChampionCatalog | undefined> {
	const target = join(root, version);
	const existing = await verifyCatalog(target, version).catch(() => undefined);
	if (existing?.tiles && existing.splashes) {
		if (existing.damaged.size)
			await repairOptional(target, version, existing, transport, upscale);
		if (!existing.minimap)
			await addMinimap(target, version, transport, upscale, progress);
		if (!existing.ults)
			await addUltimates(target, version, existing.catalog, transport);
		return existing.catalog;
	}
	const staging = await cachePath(
		root,
		`staging-${version}/manifest.json`,
		true,
	);
	const stageRoot = join(root, `staging-${version}`);
	const manifest: Record<string, Digest> = {};
	let completed = 0;
	let total = locales.length + communityFiles.length;
	progress(completed, total);

	const summaries = locales.map((locale) =>
		championSummaryFile(version, locale),
	);
	for (const file of summaries) {
		try {
			await downloadFile(stageRoot, file, transport);
		} catch (error) {
			if (error instanceof AssetHttpError && error.status === 404)
				return undefined;
			throw error;
		}
		progress(++completed, total);
	}

	async function parseSummary(locale: ChampionLocale) {
		const path = championSummaryFile(version, locale).path;
		return parseChampionSummary(
			await readJson(await cachePath(stageRoot, path), maxCatalogBytes),
		);
	}

	let localized: Record<ChampionLocale, LocalizedChampionAsset[]>;
	try {
		const english = await parseSummary("en");
		const spanish = await parseSummary("es");
		mergeChampionCatalogs(english, spanish);
		localized = { en: english, es: spanish };
	} catch (error) {
		// Download invalid catalogs again next time, even after a full transfer.
		for (const { path } of summaries)
			await rm(await cachePath(stageRoot, path), { force: true });
		throw error;
	}

	for (const locale of locales) {
		const path = catalogPath(locale);
		manifest[path] = await writeJson(
			await cachePath(stageRoot, path, true),
			localized[locale],
		);
	}
	const images = [
		...localized.en.map((champion) => portraitFile(version, champion)),
		...communityFiles,
	];
	// Each minimap counts too: its upscale takes a second or two (#1310).
	const minimapCount = minimapFiles(version).length;
	total = completed + images.length + localized.en.length + minimapCount;
	progress(completed, total);
	for (const file of images) {
		manifest[file.path] = await downloadFile(stageRoot, file, transport);
		progress(++completed, total);
	}
	for (const champion of localized.en) {
		const art = await downloadArt(stageRoot, version, champion, transport);
		if (art.tile) manifest[tilePath(champion)] = art.tile;
		if (art.splash) manifest[splashPath(champion)] = art.splash;
		if (art.ult) manifest[ultPath(champion)] = art.ult;
		progress(++completed, total);
	}
	Object.assign(
		manifest,
		await downloadMinimaps(stageRoot, version, transport, upscale, () =>
			progress(++completed, total),
		),
	);
	await writeJson(staging, {
		version,
		tiles: true,
		splashes: true,
		minimap: minimapGeneration,
		ults: true,
		files: manifest,
	});
	const verified = await verifyCatalog(stageRoot, version);
	if (!verified) throw new Error("Staged assets failed verification");
	await rm(join(stageRoot, "upstream"), { recursive: true, force: true });
	const previous = `${target}.previous`;
	if (await statIfPresent(target)) {
		await rm(previous, { recursive: true, force: true });
		await rename(target, previous);
		await syncDirectory(root);
	}
	await rename(stageRoot, target);
	await syncDirectory(root);
	// The new version is in place: an old copy still held open (EBUSY on
	// Windows) is left for pruneVersions.
	await rm(previous, { recursive: true, force: true }).catch(() => undefined);
	return verified.catalog;
}

/**
 * Adds the minimaps to a complete cache made before them (#1013), or before
 * they were enlarged with the elemental rifts (#1310): only those files are
 * downloaded, and the manifest marks them as tried even if they are missing,
 * so a patch without them is not asked for again.
 */
async function addMinimap(
	target: string,
	version: string,
	transport: AssetTransport,
	upscale: MinimapUpscale,
	progress: Progress,
) {
	const path = await cachePath(target, "manifest.json");
	const read = await readJson(path, manifestLimit);
	if (!isRecord(read) || !isRecord(read.files)) return;
	// The manifest first forgets the old minimaps: each new one is written
	// over its file, and a cut halfway must not leave a listed file whose
	// digest no longer matches, which would invalidate the whole cache.
	const { minimap: _old, ...manifest } = read;
	const files = Object.fromEntries(
		Object.entries(read.files).filter(([file]) => !file.startsWith("map/")),
	);
	await writeJson(path, { ...manifest, files });
	await syncDirectory(target);
	const total = minimapFiles(version).length;
	let completed = 0;
	progress(completed, total);
	const minimaps = await downloadMinimaps(
		target,
		version,
		transport,
		upscale,
		() => progress(++completed, total),
	);
	await writeJson(path, {
		...manifest,
		minimap: minimapGeneration,
		files: { ...files, ...minimaps },
	});
	await syncDirectory(target);
}

/**
 * Adds the ultimate icons to a complete cache made before them (#1183): the
 * champions' game data is read again and the manifest marks them as tried,
 * even for a champion without one, so they are not asked for on every start.
 * Without network nothing is marked and the next start tries again.
 */
async function addUltimates(
	target: string,
	version: string,
	catalog: ChampionCatalog,
	transport: AssetTransport,
) {
	const path = await cachePath(target, "manifest.json");
	const manifest = await readJson(path, manifestLimit);
	if (!isRecord(manifest) || !isRecord(manifest.files)) return;
	const files: Record<string, Digest> = {};
	try {
		for (const champion of catalog) {
			const ult = await downloadUltimate(target, version, champion, transport);
			if (ult) files[ultPath(champion)] = ult;
		}
	} finally {
		await rm(join(target, "upstream"), { recursive: true, force: true });
	}
	await writeJson(path, {
		...manifest,
		ults: true,
		files: { ...manifest.files, ...files },
	});
	await syncDirectory(target);
}

/** A 404 means the server has no such file; any other failure is thrown. */
function missing(error: unknown): undefined {
	if (error instanceof AssetHttpError && error.status === 404) return undefined;
	throw error;
}

/** An image the UI can do without: missing or unverifiable, it is skipped. */
async function downloadOptional(
	stageRoot: string,
	file: AssetFile | undefined,
	transport: AssetTransport,
): Promise<Digest | undefined> {
	if (!file) return undefined;
	try {
		return await downloadFile(stageRoot, file, transport);
	} catch (error) {
		if (error instanceof NetworkUnavailable) throw error;
		return undefined;
	}
}

/**
 * The base skin's tile and landscape splash. Missing or unexpected champion
 * data leaves the champion with its icon; a missing splash keeps the tile.
 */
async function downloadArt(
	stageRoot: string,
	version: string,
	champion: LocalizedChampionAsset,
	transport: AssetTransport,
): Promise<{
	tile?: Digest | undefined;
	splash?: Digest | undefined;
	ult?: Digest | undefined;
}> {
	const data = championDataFile(version, champion);
	if (!(await downloadFile(stageRoot, data, transport).catch(missing)))
		return {};
	const json = await readJson(
		await cachePath(stageRoot, data.path),
		maxChampionDataBytes,
	);
	const download = (file: ReturnType<typeof tileFile>) =>
		file && downloadFile(stageRoot, file, transport).catch(missing);
	return {
		tile: await download(tileFile(version, champion, json)),
		splash: await download(splashFile(version, champion, json)),
		ult: await downloadOptional(
			stageRoot,
			ultFile(version, champion, json),
			transport,
		),
	};
}

/** One champion's R icon: missing, wrong or unexpected data leaves it without. */
async function downloadUltimate(
	stageRoot: string,
	version: string,
	champion: Pick<LocalizedChampionAsset, "id" | "key">,
	transport: AssetTransport,
) {
	const data = championDataFile(version, champion);
	try {
		await downloadFile(stageRoot, data, transport);
	} catch (error) {
		if (error instanceof NetworkUnavailable) throw error;
		return undefined;
	}
	const json = await readJson(
		await cachePath(stageRoot, data.path),
		maxChampionDataBytes,
	).catch(() => undefined);
	return downloadOptional(
		stageRoot,
		ultFile(version, champion, json),
		transport,
	);
}

export async function activateVersion(
	root: string,
	version: string,
): Promise<void> {
	await writeJson(await cachePath(root, "current.json"), { version });
	await syncDirectory(root);
}

export async function pruneVersions(
	root: string,
	current: string,
): Promise<void> {
	for (const entry of await readdir(root, { withFileTypes: true })) {
		// Staging folders, and the old copy a cut replacement left behind (#1361).
		const version = entry.name
			.replace(/^staging-/, "")
			.replace(/\.previous$/, "");
		if (entry.isDirectory() && isVersion(version) && entry.name !== current) {
			await rm(join(root, entry.name), { recursive: true, force: true });
		}
	}
}
