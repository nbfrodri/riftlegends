import { rm } from "node:fs/promises";
import { join } from "node:path";
import {
	type CachedItems,
	itemNamesFileSchema,
	localizedNameSchema,
	maxCachedItems,
	sniffImageMime,
} from "@rift-legends/contracts";
import { realItemBuildsSchema } from "@rift-legends/contracts/real-item-builds";
import {
	type AssetFile,
	communityDragon,
	isRecord,
	manifestLimit,
	maxCatalogBytes,
	maxImageBytes,
} from "./catalog";
import {
	cachePath,
	type Digest,
	isDigest,
	matches,
	readJson,
	syncDirectory,
	writeJson,
} from "./disk";
import { downloadFile, unavailable } from "./download";
import {
	AssetHttpError,
	type AssetTransport,
	NetworkUnavailable,
} from "./transport";

/** Real item names (plan 46, #1527): `{ id: { en, es } }` of the builds' items. */
export type ItemNames = Record<string, { en: string; es: string }>;

export const itemNamesPath = "catalog/items.json";
const itemIconPath = (id: number) => `items/${id}.png`;
/** ARAM and Arena copies of an item have 6-digit ids and no icon of their own here. */
const maxRiftItemId = 99_999;
const itemIconFilePattern = /^items\/([1-9]\d{0,4})\.png$/;

/** The item whose icon a cache file is, or undefined for any other file. */
export function itemOfIcon(path: string): number | undefined {
	const match = itemIconFilePattern.exec(path);
	return match ? Number(match[1]) : undefined;
}

/**
 * The Summoner's Rift items of the builds (#1526), sorted; none for a file
 * that breaks their contract or names more than main caches.
 */
export function wantedItemIds(builds: unknown): number[] {
	const parsed = realItemBuildsSchema.safeParse(builds);
	if (!parsed.success || parsed.data.items.length > maxCachedItems) return [];
	return parsed.data.items
		.map(({ id }) => id)
		.filter((id) => id <= maxRiftItemId)
		.sort((a, b) => a - b);
}

const gameData = "plugins/rcp-be-lol-game-data/global";
const itemLocales = { en: "default", es: "es_es" } as const;

function itemCatalogFile(
	version: string,
	locale: keyof typeof itemLocales,
): AssetFile {
	return {
		path: `upstream/items/${locale}.json`,
		url: new URL(
			`/${version}/${gameData}/${itemLocales[locale]}/v1/items.json`,
			communityDragon,
		),
		limit: maxCatalogBytes,
	};
}

// The game data names each icon under Items/Icons2D, in mixed case, at most
// two folders deep. Every folder and file name is letters, digits and `_`
// parts joined by single dots, so no segment can be `.` or `..`.
const segment = "[a-z0-9_]{1,64}(?:\\.[a-z0-9_]{1,64}){0,3}";
const itemIconPattern = new RegExp(
	`^/lol-game-data/assets/assets/items/icons2d/((?:${segment}/){0,2}${segment}\\.png)$`,
);
const servedIcons = `${gameData}/default/assets/items/icons2d/`;

/**
 * An item's icon (PNG, at most 1 MB) named by CommunityDragon's untrusted
 * `iconPath`, lower-cased as served, or undefined when it does not match the
 * known folder.
 */
export function itemIconFile(
	version: string,
	id: number,
	iconPath: unknown,
): AssetFile | undefined {
	if (typeof iconPath !== "string" || iconPath.length > 256) return undefined;
	const file = itemIconPattern.exec(iconPath.toLowerCase())?.[1];
	if (!file) return undefined;
	const url = new URL(`/${version}/${servedIcons}${file}`, communityDragon);
	// Defence in depth: the pattern already keeps the URL on this path.
	if (
		url.origin !== communityDragon ||
		!url.pathname.startsWith(`/${version}/${servedIcons}`)
	)
		return undefined;
	return {
		path: itemIconPath(id),
		url,
		limit: maxImageBytes,
		check: (bytes) => sniffImageMime(bytes) === "image/png",
	};
}

type UpstreamItem = { name: unknown; iconPath: unknown };

/** The wanted items of one untrusted `items.json`, by id; none if invalid. */
function wantedEntries(catalog: unknown, wanted: ReadonlySet<number>) {
	if (!Array.isArray(catalog) || catalog.length > 8 * maxCachedItems)
		return undefined;
	const entries = new Map<number, UpstreamItem>();
	for (const entry of catalog)
		if (isRecord(entry) && typeof entry.id === "number" && wanted.has(entry.id))
			entries.set(entry.id, { name: entry.name, iconPath: entry.iconPath });
	return entries;
}

/**
 * Names and icons of `ids` from the patch's catalogs. A catalog the patch
 * does not have (404, 410) or an invalid one gives none, all tried and
 * `listed` false (#1531); no network or a server error throws, so nothing is
 * taken as tried. An icon that fails is skipped.
 */
async function downloadItems(
	root: string,
	version: string,
	ids: readonly number[],
	transport: AssetTransport,
): Promise<{
	names: ItemNames;
	icons: Record<string, Digest>;
	/** All of `ids` but those whose icon met a server error: asked again. */
	tried: number[];
	/** Whether both catalogs were read: without them no name is known. */
	listed: boolean;
}> {
	const wanted = new Set(ids);
	const catalogs = [];
	for (const locale of ["en", "es"] as const) {
		const file = itemCatalogFile(version, locale);
		const entries =
			(await downloadFile(root, file, transport).catch(unavailable)) &&
			wantedEntries(
				await readJson(await cachePath(root, file.path), maxCatalogBytes),
				wanted,
			);
		if (!entries)
			return { names: {}, icons: {}, tried: [...ids], listed: false };
		catalogs.push(entries);
	}
	const [english, spanish] = catalogs;
	const names: ItemNames = {};
	const icons: Record<string, Digest> = {};
	const retry = new Set<number>();
	for (const id of ids) {
		const en = english?.get(id);
		const name = localizedNameSchema.safeParse({
			en: en?.name,
			es: spanish?.get(id)?.name,
		}).data;
		if (!en || !name) continue;
		names[id] = name;
		const icon = await downloadIcon(
			root,
			itemIconFile(version, id, en.iconPath),
			transport,
		);
		if (icon === "retry") retry.add(id);
		else if (icon) icons[itemIconPath(id)] = icon;
	}
	return {
		names,
		icons,
		tried: ids.filter((id) => !retry.has(id)),
		listed: true,
	};
}

/**
 * One item's icon. A server error (5xx, 429, 403…) asks for it again on the
 * next start; a 404, a bad path or bytes that fail their check skip it; no
 * network throws.
 */
async function downloadIcon(
	root: string,
	file: AssetFile | undefined,
	transport: AssetTransport,
): Promise<Digest | "retry" | undefined> {
	if (!file) return undefined;
	try {
		return await downloadFile(root, file, transport);
	} catch (error) {
		if (error instanceof NetworkUnavailable) throw error;
		if (error instanceof AssetHttpError && error.status !== 404) return "retry";
		return undefined;
	}
}

/**
 * The items of a new patch's cache: the files for its manifest and the ids
 * tried. A server error or a cut leaves them untried, so the next start
 * completes them without holding up the patch; a lost network throws.
 */
export async function stageItems(
	root: string,
	version: string,
	ids: readonly number[],
	transport: AssetTransport,
): Promise<{ files: Record<string, Digest>; tried: readonly number[] }> {
	if (!ids.length) return { files: {}, tried: [] };
	try {
		const { names, icons, tried } = await downloadItems(
			root,
			version,
			ids,
			transport,
		);
		const digest = await writeJson(
			await cachePath(root, itemNamesPath, true),
			names,
		);
		return { files: { ...icons, [itemNamesPath]: digest }, tried };
	} catch (error) {
		if (error instanceof NetworkUnavailable) throw error;
		return { files: {}, tried: [] };
	}
}

/** The wanted items a cache has not tried yet, or whose files are damaged. */
export function missingItems(
	items: VerifiedItems,
	wanted: readonly number[],
): number[] {
	return wanted.filter((id) => !items.tried.has(id));
}

/** What a verified cache holds of the items. */
export interface VerifiedItems {
	names: ItemNames;
	/** Items downloaded (with or without icon) whose files are intact. */
	tried: ReadonlySet<number>;
}

/** The manifest's tried items, minus those whose listed icon is damaged. */
export function triedItems(
	listed: unknown,
	names: ItemNames | undefined,
	broken: ReadonlySet<number>,
): ReadonlySet<number> {
	if (!names || !Array.isArray(listed)) return new Set();
	return new Set(
		listed.filter(
			(id): id is number =>
				typeof id === "number" && Number.isInteger(id) && !broken.has(id),
		),
	);
}

/** The cached names, or undefined when the file is absent, damaged or invalid. */
export async function readItemNames(
	root: string,
	digests: Record<string, unknown>,
): Promise<ItemNames | undefined> {
	const digest = digests[itemNamesPath];
	const path = await cachePath(root, itemNamesPath);
	if (!isDigest(digest) || !(await matches(path, digest, maxCatalogBytes)))
		return undefined;
	return itemNamesFileSchema.safeParse(await readJson(path, maxCatalogBytes))
		.data;
}

/**
 * Downloads the items a complete cache lacks: new in the builds, or damaged.
 * Their names join the known ones and the manifest lists the new files and
 * the tried ids in one atomic write; a cut or a server error throws before
 * it, so the next start asks again. Without catalogs the known names stay.
 */
export async function addItems(
	target: string,
	version: string,
	known: VerifiedItems,
	ids: readonly number[],
	transport: AssetTransport,
) {
	const path = await cachePath(target, "manifest.json");
	const manifest = await readJson(path, manifestLimit);
	if (!isRecord(manifest) || !isRecord(manifest.files)) return;
	const { names, icons, tried, listed } = await downloadItems(
		target,
		version,
		ids,
		transport,
	);
	const again = new Set(ids);
	const kept = Object.entries(manifest.files).filter(([file]) => {
		const id = itemOfIcon(file);
		return id === undefined || !again.has(id);
	});
	const merged = Object.fromEntries(
		Object.entries(known.names).filter(
			([id]) => !listed || !again.has(Number(id)),
		),
	);
	const digest = await writeJson(await cachePath(target, itemNamesPath, true), {
		...merged,
		...names,
	});
	await syncDirectory(join(target, "catalog"));
	await writeJson(path, {
		...manifest,
		items: [...new Set([...known.tried, ...tried])].sort((a, b) => a - b),
		files: { ...Object.fromEntries(kept), ...icons, [itemNamesPath]: digest },
	});
	await syncDirectory(target);
	await rm(join(target, "upstream"), { recursive: true, force: true });
}

/**
 * The items of the active patch for the renderer: names, and whether the
 * icon on disk still matches the manifest. Empty without a readable cache.
 */
export async function cachedItems(folder: string): Promise<CachedItems> {
	try {
		const manifest = await readJson(
			await cachePath(folder, "manifest.json"),
			manifestLimit,
		);
		if (!isRecord(manifest) || !isRecord(manifest.files)) return {};
		const names = (await readItemNames(folder, manifest.files)) ?? {};
		const files = manifest.files;
		const intact = async (id: string) => {
			const path = itemIconPath(Number(id));
			const digest = files[path];
			return (
				isDigest(digest) &&
				(await matches(await cachePath(folder, path), digest, maxImageBytes))
			);
		};
		return Object.fromEntries(
			await Promise.all(
				Object.entries(names).map(async ([id, name]) => [
					id,
					{ ...name, icon: await intact(id) },
				]),
			),
		);
	} catch {
		return {};
	}
}
