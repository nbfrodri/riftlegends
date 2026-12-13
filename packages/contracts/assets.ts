import { z } from "zod";

export const assetRequestArgs = z.tuple([]);

export const maxAssetChampions = 512;

export const championAssetIdSchema = z
	.string()
	.regex(/^[A-Za-z0-9]{1,64}$/)
	.refine((id) => !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(id));

export const championAssetClassesSchema = z
	.array(z.enum(["fighter", "tank", "mage", "assassin", "marksman", "support"]))
	.min(1)
	.max(6)
	.refine((classes) => new Set(classes).size === classes.length);

const championAssetIdentity = {
	id: championAssetIdSchema,
	key: z.number().int().min(1).max(9999),
	classes: championAssetClassesSchema,
};

const championName = z.string().min(1).max(128);
const championTitle = z.string().min(1).max(256);

export const localizedChampionAssetSchema = z.strictObject({
	...championAssetIdentity,
	name: championName,
	title: championTitle,
});
export type LocalizedChampionAsset = z.infer<
	typeof localizedChampionAssetSchema
>;

function uniqueChampions(champions: readonly { id: string; key: number }[]) {
	return (
		new Set(champions.map(({ id }) => id.toLowerCase())).size ===
			champions.length &&
		new Set(champions.map(({ key }) => key)).size === champions.length
	);
}

export const localizedChampionCatalogSchema = z
	.array(localizedChampionAssetSchema)
	.min(1)
	.max(maxAssetChampions)
	.refine(uniqueChampions, "Duplicate champion identity");

// Shown as text: no control nor bidi characters that could reorder the line.
const displayName = championName.refine(
	(name) => !/[\p{Cc}\p{Cf}]/u.test(name),
);
/** A game data name in English and Spanish: an ultimate's (#1288), an item's. */
export const localizedNameSchema = z.strictObject({
	es: displayName,
	en: displayName,
});
export const championUltimateNamesSchema = localizedNameSchema;

/** The cached ultimate names by champion id (#1288), apart from the catalog. */
export const championUltimatesFileSchema = z
	.record(championAssetIdSchema, championUltimateNamesSchema)
	.refine((names) => Object.keys(names).length <= maxAssetChampions);

/** The most items main caches (plan 46): more than the builds ever name. */
export const maxCachedItems = 512;

/** A Summoner's Rift item id as a record key: ARAM and Arena copies are 6 digits. */
const cachedItemIdSchema = z.string().regex(/^[1-9]\d{0,4}$/);

/** The cached item names by id (plan 46, #1527), from CommunityDragon. */
export const itemNamesFileSchema = z
	.record(cachedItemIdSchema, localizedNameSchema)
	.refine((names) => Object.keys(names).length <= maxCachedItems);

/** The part of `item-builds.json` main reads: which items to cache. */
export const itemBuildIdsSchema = z.object({
	items: z
		.array(z.object({ id: z.number().int().min(1).max(99_999) }))
		.max(maxCachedItems),
});

/** What the renderer gets of each cached item: its names and whether its icon is cached. */
export type CachedItems = Record<
	string,
	{ readonly en: string; readonly es: string; readonly icon: boolean }
>;

export const championCatalogSchema = z
	.array(
		z.strictObject({
			...championAssetIdentity,
			names: z.strictObject({ es: championName, en: championName }),
			titles: z.strictObject({ es: championTitle, en: championTitle }),
			/** The ultimate's name (#1288); absent when the game data lacks it. */
			ultimates: championUltimateNamesSchema.optional(),
		}),
	)
	.min(1)
	.max(maxAssetChampions)
	.refine(uniqueChampions, "Duplicate champion identity");
export type ChampionCatalog = z.infer<typeof championCatalogSchema>;

export interface AssetProgress {
	readonly completed: number;
	readonly total: number;
	/** Verified installed version available during a background startup update. */
	readonly cachedVersion?: string;
	/**
	 * The cache lacks assets the app uses (#555): startup keeps the loading
	 * screen until they are downloaded.
	 */
	readonly incomplete?: boolean;
}

/** Why the disk refused a download (#1364): it is full or cannot be written. */
export type AssetDiskFailure = "disk-full" | "read-only";

export type AssetStatus =
	| { state: "missing" }
	| { state: "syncing"; progress: AssetProgress }
	/** `incomplete`: usable, but some official assets are missing (offline). */
	| { state: "ready"; version: string; incomplete?: true }
	/** `disk`: the disk was to blame, not the network. */
	| { state: "error"; disk?: AssetDiskFailure };
