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

/** An ultimate's name in English and Spanish, from the game data (#1288). */
// Shown as text: no control nor bidi characters that could reorder the line.
const ultimateName = championName.refine(
	(name) => !/[\p{Cc}\p{Cf}]/u.test(name),
);
export const championUltimateNamesSchema = z.strictObject({
	es: ultimateName,
	en: ultimateName,
});

/** The cached ultimate names by champion id (#1288), apart from the catalog. */
export const championUltimatesFileSchema = z
	.record(championAssetIdSchema, championUltimateNamesSchema)
	.refine((names) => Object.keys(names).length <= maxAssetChampions);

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
