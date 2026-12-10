import { readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import {
	type ChampionCatalog,
	championUltimatesFileSchema,
	type LocalizedChampionAsset,
	localizedChampionCatalogSchema,
} from "@rift-legends/contracts";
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
	mergeChampionCatalogs,
	minimapFile,
	minimapPath,
	parseChampionSummary,
	portraitFile,
	spanishChampionDataFile,
	splashFile,
	splashPath,
	tileFile,
	tilePath,
	ultFile,
	ultimateName,
	ultimateNamesPath,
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
import {
	AssetHttpError,
	type AssetTransport,
	NetworkUnavailable,
} from "./transport";

type Progress = (completed: number, total: number) => void;
// Room for an icon and a tile per champion, up to maxAssetChampions.
const manifestLimit = 512 * 1024;
const locales = ["en", "es"] as const;

interface VerifiedCatalog {
	catalog: ChampionCatalog;
	/** False for a cache made before champion tiles (#367). */
	tiles: boolean;
	/** False for a cache made before landscape splashes (#494). */
	splashes: boolean;
	/** False for a cache made before the match minimap (#876, #1013). */
	minimap: boolean;
	/** False for a cache made before the ultimate icons (#1183). */
	ults: boolean;
	/** False for a cache made before the ultimates' names (#1288). */
	ultimateNames: boolean;
}

type UltimateNames = Record<string, { en: string; es: string }>;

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
	// Unlisted, the names file is ignored: a crash wrote it before the manifest.
	let ultimates: UltimateNames = {};
	if (Object.hasOwn(digests, ultimateNamesPath)) {
		if (!(await verifyFile(ultimateNamesPath, maxCatalogBytes)))
			throw new Error("Invalid cached ultimate names digest");
		ultimates = championUltimatesFileSchema.parse(
			await readJson(
				await cachePath(root, ultimateNamesPath),
				maxCatalogBytes,
			),
		);
	}
	const catalog = mergeChampionCatalogs(english, spanish).map((champion) => {
		const names = ultimates[champion.id];
		return names ? { ...champion, ultimates: names } : champion;
	});
	const required = [
		...communityFiles,
		...english.map((champion) => portraitFile(version, champion)),
	];
	// A champion's tile and splash are optional: the UI falls back to its icon.
	const limits = new Map([
		...locales.map((locale) => [catalogPath(locale), maxCatalogBytes] as const),
		[ultimateNamesPath, maxCatalogBytes] as const,
		...required.map(({ path, limit }) => [path, limit] as const),
		...english.map((champion) => [tilePath(champion), maxImageBytes] as const),
		...english.map(
			(champion) => [splashPath(champion), maxImageBytes] as const,
		),
		...english.map((champion) => [ultPath(champion), maxImageBytes] as const),
		// Optional too (#876): the match map draws its own ground without it.
		[minimapPath, maxImageBytes] as const,
	]);
	// A cleared cache (#748) keeps only the catalog: its images are downloaded again.
	const images = manifest.images !== false;
	if (images && required.some(({ path }) => !Object.hasOwn(digests, path)))
		return undefined;
	for (const path of Object.keys(digests)) {
		const limit = limits.get(path);
		if (!limit || !(await verifyFile(path, limit))) return undefined;
	}
	return {
		catalog,
		tiles: manifest.tiles === true,
		splashes: manifest.splashes === true,
		minimap: manifest.minimap === true,
		ults: manifest.ults === true,
		ultimateNames: manifest.ultimateNames === true,
	};
}

export async function readActiveVersion(
	pointer: string,
): Promise<string | undefined> {
	const current = await readJson(pointer, 256);
	return isRecord(current) && isVersion(current.version)
		? current.version
		: undefined;
}

export async function activeCatalog(root: string) {
	try {
		const version = await readActiveVersion(
			await cachePath(root, "current.json"),
		);
		if (!version) return undefined;
		const verified = await verifyCatalog(join(root, version), version);
		return verified && { version, ...verified };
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
	const { version, catalog } = active;
	const target = join(root, version);
	const manifestPath = await cachePath(target, "manifest.json");
	const manifest = await readJson(manifestPath, manifestLimit);
	if (!isRecord(manifest) || !isRecord(manifest.files)) return undefined;
	const digests = manifest.files;
	// The ultimates' names (#1288) are catalog data too: they stay.
	const kept = [
		...locales.map(catalogPath),
		...(Object.hasOwn(digests, ultimateNamesPath) ? [ultimateNamesPath] : []),
	];
	const files = Object.fromEntries(kept.map((path) => [path, digests[path]]));
	// The manifest goes first: a crash later only leaves unlisted files behind.
	await writeJson(manifestPath, {
		version,
		images: false,
		ultimateNames: manifest.ultimateNames === true,
		files,
	});
	await syncDirectory(target);
	await removeAllBut(target, ["catalog", "manifest.json"]);
	await removeAllBut(join(target, "catalog"), [
		...locales.map((l) => `${l}.json`),
		"ultimates.json",
	]);
	await removeAllBut(root, [version, "current.json"]);
	return { version, catalog };
}

async function removeAllBut(folder: string, keep: readonly string[]) {
	for (const entry of await readdir(folder))
		if (!keep.includes(entry))
			await rm(join(folder, entry), { recursive: true, force: true });
}

export async function prepareVersion(
	root: string,
	version: string,
	transport: AssetTransport,
	progress: Progress,
): Promise<ChampionCatalog | undefined> {
	const target = join(root, version);
	const existing = await verifyCatalog(target, version).catch(() => undefined);
	if (existing?.tiles && existing.splashes) {
		if (!existing.minimap) await addMinimap(target, version, transport);
		if (!existing.ults)
			await addUltimates(target, version, existing.catalog, transport);
		if (existing.ultimateNames) return existing.catalog;
		await addUltimateNames(target, version, existing.catalog, transport);
		return (await verifyCatalog(target, version))?.catalog;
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
	total = completed + images.length + localized.en.length;
	progress(completed, total);
	for (const file of images) {
		manifest[file.path] = await downloadFile(stageRoot, file, transport);
		progress(++completed, total);
	}
	const ultimates: UltimateNames = {};
	for (const champion of localized.en) {
		const art = await downloadArt(stageRoot, version, champion, transport);
		if (art.tile) manifest[tilePath(champion)] = art.tile;
		if (art.splash) manifest[splashPath(champion)] = art.splash;
		if (art.ult) manifest[ultPath(champion)] = art.ult;
		const es =
			art.ultimate &&
			(await downloadUltimateName(stageRoot, version, champion, transport));
		if (art.ultimate && es)
			ultimates[champion.id] = { en: art.ultimate, es };
		progress(++completed, total);
	}
	manifest[ultimateNamesPath] = await writeJson(
		await cachePath(stageRoot, ultimateNamesPath, true),
		ultimates,
	);
	const minimap = await downloadOptional(
		stageRoot,
		minimapFile(version),
		transport,
	);
	if (minimap) manifest[minimapPath] = minimap;
	await writeJson(staging, {
		version,
		tiles: true,
		splashes: true,
		minimap: true,
		ults: true,
		ultimateNames: true,
		files: manifest,
	});
	const verified = await verifyCatalog(stageRoot, version);
	if (!verified) throw new Error("Staged assets failed verification");
	await rm(join(stageRoot, "upstream"), { recursive: true, force: true });
	await rm(target, { recursive: true, force: true });
	await rename(stageRoot, target);
	await syncDirectory(root);
	return verified.catalog;
}

/**
 * Adds the minimap to a complete cache made before it (#1013): only that file
 * is downloaded, and the manifest marks it as tried even if it is missing, so
 * a patch without it is not asked for again.
 */
async function addMinimap(
	target: string,
	version: string,
	transport: AssetTransport,
) {
	const path = await cachePath(target, "manifest.json");
	const manifest = await readJson(path, manifestLimit);
	if (!isRecord(manifest) || !isRecord(manifest.files)) return;
	const minimap = await downloadOptional(
		target,
		minimapFile(version),
		transport,
	);
	await writeJson(path, {
		...manifest,
		minimap: true,
		files: { ...manifest.files, ...(minimap && { [minimapPath]: minimap }) },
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

/**
 * Adds the ultimates' names to a complete cache made before them (#1288).
 * Crash-safe: the names go to a file the manifest does not list yet, then the
 * manifest lists it and sets the flag in one atomic write. A download cut
 * halfway throws before either, so the installed catalog stays as it was and
 * the next start tries again.
 */
async function addUltimateNames(
	target: string,
	version: string,
	catalog: ChampionCatalog,
	transport: AssetTransport,
) {
	const path = await cachePath(target, "manifest.json");
	const manifest = await readJson(path, manifestLimit);
	if (!isRecord(manifest) || !isRecord(manifest.files)) return;
	const names: UltimateNames = {};
	try {
		for (const champion of catalog) {
			const en = ultimateName(
				champion,
				await readChampionData(
					target,
					championDataFile(version, champion),
					transport,
				),
			);
			const es =
				en &&
				(await downloadUltimateName(target, version, champion, transport));
			if (en && es) names[champion.id] = { en, es };
		}
	} finally {
		await rm(join(target, "upstream"), { recursive: true, force: true });
	}
	const digest = await writeJson(
		await cachePath(target, ultimateNamesPath, true),
		names,
	);
	await syncDirectory(join(target, "catalog"));
	await writeJson(path, {
		...manifest,
		ultimateNames: true,
		files: { ...manifest.files, [ultimateNamesPath]: digest },
	});
	await syncDirectory(target);
}

/**
 * Downloads and reads one champion's game data. Without network it throws;
 * missing or unreadable data is undefined.
 */
async function readChampionData(
	stageRoot: string,
	file: AssetFile,
	transport: AssetTransport,
): Promise<unknown> {
	try {
		await downloadFile(stageRoot, file, transport);
	} catch (error) {
		if (error instanceof NetworkUnavailable) throw error;
		return undefined;
	}
	return readJson(
		await cachePath(stageRoot, file.path),
		maxChampionDataBytes,
	).catch(() => undefined);
}

/** The ultimate's Spanish name, from the champion's game data in Spanish. */
async function downloadUltimateName(
	stageRoot: string,
	version: string,
	champion: Pick<LocalizedChampionAsset, "key">,
	transport: AssetTransport,
) {
	return ultimateName(
		champion,
		await readChampionData(
			stageRoot,
			spanishChampionDataFile(version, champion),
			transport,
		),
	);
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
	/** The ultimate's English name, from the same file (#1288). */
	ultimate?: string | undefined;
}> {
	const missing = (error: unknown) => {
		if (error instanceof AssetHttpError && error.status === 404)
			return undefined;
		throw error;
	};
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
		ultimate: ultimateName(champion, json),
	};
}

/** One champion's R icon: missing, wrong or unexpected data leaves it without. */
async function downloadUltimate(
	stageRoot: string,
	version: string,
	champion: Pick<LocalizedChampionAsset, "id" | "key">,
	transport: AssetTransport,
) {
	const json = await readChampionData(
		stageRoot,
		championDataFile(version, champion),
		transport,
	);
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
		const version = entry.name.startsWith("staging-")
			? entry.name.slice(8)
			: entry.name;
		if (entry.isDirectory() && isVersion(version) && entry.name !== current) {
			await rm(join(root, entry.name), { recursive: true, force: true });
		}
	}
}
