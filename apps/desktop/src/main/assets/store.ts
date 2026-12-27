import { readdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
	type ChampionCatalog,
	championUltimatesFileSchema,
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
	drakeFiles,
	isRecord,
	isVersion,
	manifestLimit,
	maxCatalogBytes,
	maxChampionDataBytes,
	maxImageBytes,
	maxMinimapBytes,
	mergeChampionCatalogs,
	minimapFiles,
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
import {
	downloadFile,
	downloadOptional,
	missing,
	unavailable,
} from "./download";
import { addDrakes, downloadDrakes, stageDrakes } from "./drake-cache";
import {
	addItems,
	itemNamesPath,
	itemOfIcon,
	missingItems,
	readItemNames,
	stageItems,
	triedItems,
	type VerifiedItems,
} from "./items";
import { downloadMinimaps, type MinimapUpscale } from "./minimap-cache";
import { AssetHttpError, type AssetTransport } from "./transport";

type Progress = (completed: number, total: number) => void;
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
	/** False for a cache made before the ultimates' names (#1288). */
	ultimateNames: boolean;
	/** False for a cache made before the dragon types' icons (#2142). */
	drakes: boolean;
	/** The real items' names and the ones tried (plan 46, #1527). */
	items: VerifiedItems;
	/** Item icons that failed verification: deleted and downloaded again. */
	brokenItems: string[];
}

type UltimateNames = Record<string, { en: string; es: string }>;

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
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
	// Optional (#1288): unlisted, a crash wrote it before the manifest; damaged,
	// the catalog opens without names and the next sync downloads them again.
	const ultimates =
		Object.hasOwn(digests, ultimateNamesPath) &&
		(await verifyFile(ultimateNamesPath, maxCatalogBytes))
			? championUltimatesFileSchema.safeParse(
					await readJson(
						await cachePath(root, ultimateNamesPath),
						maxCatalogBytes,
					),
				).data
			: undefined;
	const catalog = mergeChampionCatalogs(english, spanish).map((champion) =>
		ultimates && Object.hasOwn(ultimates, champion.id)
			? { ...champion, ultimates: ultimates[champion.id] }
			: champion,
	);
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
		// Optional too (#2142): a type without its icon keeps the fallback.
		...drakeFiles.map(({ path, limit }) => [path, limit] as const),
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
	const brokenItems: string[] = [];
	for (const path of Object.keys(digests)) {
		if (path === ultimateNamesPath || path === itemNamesPath) continue;
		// Optional too (#1527): a damaged item icon is downloaded again alone.
		if (itemOfIcon(path) !== undefined) {
			if (!(await verifyFile(path, maxImageBytes))) brokenItems.push(path);
			continue;
		}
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
		ultimateNames: manifest.ultimateNames === true && !!ultimates,
		drakes: manifest.drakes === true,
		items: await verifyItems(root, digests, manifest.items, brokenItems),
		brokenItems,
	};
}

/** The cached items; a damaged names file makes every item missing again. */
async function verifyItems(
	root: string,
	digests: Record<string, unknown>,
	listed: unknown,
	broken: readonly string[],
): Promise<VerifiedItems> {
	const names = await readItemNames(root, digests).catch(() => undefined);
	const brokenIds = new Set(broken.flatMap((path) => itemOfIcon(path) ?? []));
	return { names: names ?? {}, tried: triedItems(listed, names, brokenIds) };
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
		for (const path of [
			...(verified?.damaged ?? []),
			...(verified?.brokenItems ?? []),
		])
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
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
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
		Object.assign(
			files,
			await downloadDrakes(
				target,
				transport,
				drakeFiles.filter(({ path }) => damaged.has(path)),
			),
		);
	} finally {
		await rm(join(target, "upstream"), { recursive: true, force: true });
	}
	await writeJson(path, { ...manifest, files });
	await syncDirectory(target);
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export async function prepareVersion(
	root: string,
	version: string,
	transport: AssetTransport,
	progress: Progress,
	upscale: MinimapUpscale,
	itemIds: readonly number[] = [],
): Promise<ChampionCatalog | undefined> {
	const target = join(root, version);
	const existing = await verifyCatalog(target, version).catch(() => undefined);
	if (existing?.tiles && existing.splashes) {
		if (existing.damaged.size)
			await repairOptional(target, version, existing, transport, upscale);
		if (!existing.minimap)
			await addMinimap(target, version, transport, upscale, progress);
		const ultimatesMissing = !existing.ults || !existing.ultimateNames;
		if (ultimatesMissing)
			await addUltimates(target, version, existing, transport);
		const items = missingItems(existing.items, itemIds);
		if (items.length)
			await addItems(target, version, existing.items, items, transport);
		if (!existing.drakes) await addDrakes(target, transport);
		return ultimatesMissing
			? (await verifyCatalog(target, version))?.catalog
			: existing.catalog;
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
	const ultimates: UltimateNames = {};
	for (const champion of localized.en) {
		const art = await downloadArt(stageRoot, version, champion, transport);
		if (art.tile) manifest[tilePath(champion)] = art.tile;
		if (art.splash) manifest[splashPath(champion)] = art.splash;
		if (art.ult) manifest[ultPath(champion)] = art.ult;
		const es =
			art.ultimate &&
			(await downloadUltimateName(stageRoot, version, champion, transport));
		if (art.ultimate && es) ultimates[champion.id] = { en: art.ultimate, es };
		progress(++completed, total);
	}
	manifest[ultimateNamesPath] = await writeJson(
		await cachePath(stageRoot, ultimateNamesPath, true),
		ultimates,
	);
	const { files: drakeIcons, ...drakes } = await stageDrakes(
		stageRoot,
		transport,
	);
	Object.assign(manifest, drakeIcons);
	const items = await stageItems(stageRoot, version, itemIds, transport);
	Object.assign(manifest, items.files);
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
		ultimateNames: true,
		...drakes,
		items: items.tried,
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
 * Adds what a complete cache made before them lacks, in one pass over each
 * champion's game data: the ultimate icons (#1183) and the ultimates' names
 * (#1288). The manifest marks them as tried, even for a champion without one,
 * so they are not asked for on every start.
 *
 * Crash-safe: the names go to a file the manifest does not list yet, then the
 * manifest lists the new files and sets the flags in one atomic write. A cut
 * or a server error throws before either, so the installed catalog stays as it
 * was; the files already downloaded stay in `upstream/` for the next start.
 */
async function addUltimates(
	target: string,
	version: string,
	existing: Pick<VerifiedCatalog, "catalog" | "ults" | "ultimateNames">,
	transport: AssetTransport,
) {
	const path = await cachePath(target, "manifest.json");
	const manifest = await readJson(path, manifestLimit);
	if (!isRecord(manifest) || !isRecord(manifest.files)) return;
	const files: Record<string, Digest> = {};
	const names: UltimateNames = {};
	for (const champion of existing.catalog) {
		const json = await readChampionData(
			target,
			championDataFile(version, champion),
			transport,
		);
		if (!existing.ults) {
			const ult = await downloadOptional(
				target,
				ultFile(version, champion, json),
				transport,
			);
			if (ult) files[ultPath(champion)] = ult;
		}
		if (existing.ultimateNames) continue;
		const en = ultimateName(champion, json);
		const es =
			en && (await downloadUltimateName(target, version, champion, transport));
		if (en && es) names[champion.id] = { en, es };
	}
	if (!existing.ultimateNames) {
		files[ultimateNamesPath] = await writeJson(
			await cachePath(target, ultimateNamesPath, true),
			names,
		);
		await syncDirectory(join(target, "catalog"));
	}
	await writeJson(path, {
		...manifest,
		ults: true,
		ultimateNames: true,
		files: { ...manifest.files, ...files },
	});
	await syncDirectory(target);
	await rm(join(target, "upstream"), { recursive: true, force: true });
}

/**
 * Downloads and reads one champion's game data. Data the patch does not have
 * (404, 410, #1531) or unreadable data is undefined; no network, a
 * server error or a failed check throws, so nothing is marked as tried and
 * the next start asks again.
 */
async function readChampionData(
	stageRoot: string,
	file: AssetFile,
	transport: AssetTransport,
): Promise<unknown> {
	if (!(await downloadFile(stageRoot, file, transport).catch(unavailable)))
		return undefined;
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
