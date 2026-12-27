import {
	championAssetClassesSchema,
	championAssetIdSchema,
	championCatalogSchema,
	DRAKES,
	type LocalizedChampionAsset,
	localizedChampionAssetSchema,
	localizedChampionCatalogSchema,
	localizedNameSchema,
	maxAssetChampions,
	sniffImageMime,
} from "@rift-legends/contracts";
import {
	drakeIconPath,
	minimapPath,
	riftElements,
} from "../../shared/rift-elements";

export const dataDragon = "https://ddragon.leagueoflegends.com";
export const communityDragon = "https://raw.communitydragon.org";
export const versionsUrl = new URL("/api/versions.json", dataDragon);
export const maxCatalogBytes = 4 * 1024 * 1024;
export const maxImageBytes = 1024 * 1024;
export const maxChampionDataBytes = 1024 * 1024;
/** Room for every file of a patch's cache in its manifest: art per champion, items. */
export const manifestLimit = 512 * 1024;
const championLocales = { en: "en_gb", es: "es_es" } as const;
export type ChampionLocale = keyof typeof championLocales;
const gameData = "plugins/rcp-be-lol-game-data/global";

const positions = "plugins/rcp-fe-lol-parties/global/default";
const scoreboard = "game/assets/ux/scoreboard";
const minimap = "game/assets/ux/minimap/icons";
const postgame = "plugins/rcp-fe-lol-postgame/global/default";
// The feed's kill and gold icons (#1270): the in-game kill feed draws from an
// atlas, so these are the client's match history kill and the floating gold.
const matchHistory = "plugins/rcp-fe-lol-match-history/global/default";
const floatingText = "game/assets/ux/floatingtext";
// The game data's own icon paths (summoner-spells.json), lower-cased as served.
const spellIcons = `${gameData}/default/data/spells/icons2d`;

// CommunityDragon's stable latest alias. Keep upstream filenames here so a
// moved icon can be fixed without changing the local paths used by the game.
const communityIcons = {
	"roles/top.png": `${positions}/icon-position-button-top.png`,
	"roles/jungle.png": `${positions}/icon-position-button-jungle.png`,
	"roles/mid.png": `${positions}/icon-position-button-middle.png`,
	"roles/bot.png": `${positions}/icon-position-button-bottom.png`,
	"roles/support.png": `${positions}/icon-position-button-utility.png`,
	"objectives/dragon.png": `${scoreboard}/_dragon.png`,
	"objectives/baron.png": `${scoreboard}/_baronnashor.png`,
	"objectives/grub.png": `${minimap}/grub.png`,
	"objectives/herald.png": `${scoreboard}/_riftherald.png`,
	"objectives/elder.png": `${scoreboard}/_elderdrake.png`,
	"objectives/tower.png": `${minimap}/icon_ui_tower_minimap.png`,
	"objectives/inhibitor.png": `${minimap}/inhibitor.png`,
	"objectives/nexus.png": `${minimap}/nexus.png`,
	// The client's end-of-game scoreboard icons: one matching set, as SVG.
	"stats/kda.svg": `${postgame}/scoreboard-kda-icon.svg`,
	"stats/gold.svg": `${postgame}/scoreboard-coins-icon.svg`,
	"stats/cs.svg": `${postgame}/scoreboard-stat-switcher-minions-slain.svg`,
	"stats/damage.svg": `${postgame}/scoreboard-sword-icon.svg`,
	"stats/vision.svg": `${postgame}/scoreboard-stat-switcher-eye.svg`,
	// Summoner spells in the face to face (#374): 64×64 PNG each.
	"spells/barrier.png": `${spellIcons}/summonerbarrier.png`,
	"spells/cleanse.png": `${spellIcons}/summoner_boost.png`,
	"spells/exhaust.png": `${spellIcons}/summoner_exhaust.png`,
	"spells/flash.png": `${spellIcons}/summoner_flash.png`,
	"spells/ghost.png": `${spellIcons}/summoner_haste.png`,
	"spells/heal.png": `${spellIcons}/summoner_heal.png`,
	"spells/ignite.png": `${spellIcons}/summonerignite.png`,
	"spells/smite.png": `${spellIcons}/summoner_smite.png`,
	"spells/teleport.png": `${spellIcons}/summoner_teleport_new.png`,
	"feed/kill.png": `${matchHistory}/kills.png`,
	"feed/gold.png": `${floatingText}/goldicon.png`,
};

const isPng = (bytes: Buffer) => sniffImageMime(bytes) === "image/png";

/** An SVG document, not an error page served with a 200. */
const isSvg = (bytes: Buffer) => {
	const text = bytes.toString("utf8").trim();
	return /^(<\?xml[^>]*>\s*)?<svg[\s>]/.test(text) && text.endsWith("</svg>");
};

export const communityFiles = Object.entries(communityIcons).map(
	([path, upstream]) => ({
		path,
		url: new URL(`/latest/${upstream}`, communityDragon),
		limit: maxImageBytes,
		...(path.endsWith(".svg") && { check: isSvg }),
		// Spell (#374) and feed (#1270) icons: an error page served as PNG never lands.
		...((path.startsWith("spells/") || path.startsWith("feed/")) && {
			check: isPng,
		}),
	}),
);

// The scoreboard's icon of each dragon type (#2142), from the same set as the
// objectives above. The soul has no icon of its own upstream: it uses its
// type's. Apart from `communityFiles`, which are mandatory: a cache made
// before these only downloads them, and a missing one keeps its fallback.
export const drakeFiles = DRAKES.map(
	(drake) =>
		({
			path: drakeIconPath(drake),
			url: new URL(`/latest/${scoreboard}/_${drake}drake.png`, communityDragon),
			limit: maxImageBytes,
			check: isPng,
		}) satisfies AssetFile,
);

export interface AssetFile {
	path: string;
	url: URL;
	limit: number;
	/** Extra check over the complete bytes; a failure rejects the download. */
	check?: (bytes: Buffer) => boolean;
}

export function isVersion(value: unknown): value is string {
	return (
		typeof value === "string" &&
		/^(?:0|[1-9]\d{0,3})\.(?:0|[1-9]\d{0,3})$/.test(value)
	);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function catalogPath(locale: ChampionLocale) {
	return `catalog/${locale}.json`;
}

export function championSummaryFile(
	version: string,
	locale: ChampionLocale,
): AssetFile {
	return {
		path: `upstream/${locale}.json`,
		url: new URL(
			`/${version}/${gameData}/${championLocales[locale]}/v1/champion-summary.json`,
			communityDragon,
		),
		limit: maxCatalogBytes,
	};
}

// The Summoner's Rift minimap (map 11) of the catalog's patch, under the
// match map (#876), and the rift of each elemental soul (#1310). 512×512
// upstream, cached twice as large; optional: without them the map draws its
// own ground or the base rift.
const mapInfo = "game/assets/maps/info/map11";
/** The enlarged minimap: 1024×1024 RGBA, about 0.5 MB. */
export const maxMinimapBytes = 4 * 1024 * 1024;
/** Each minimap as downloaded, before the upscale writes it to `minimapPath`. */
export function minimapFiles(version: string) {
	return [undefined, ...riftElements].map((element) => ({
		path: minimapPath(element),
		file: {
			path: `upstream/${minimapPath(element)}`,
			url: new URL(
				`/${version}/${mapInfo}/2dlevelminimap_${element ?? "base"}_baron1.png`,
				communityDragon,
			),
			limit: maxImageBytes,
		} satisfies AssetFile,
	}));
}

export function portraitFile(
	version: string,
	champion: LocalizedChampionAsset,
): AssetFile {
	return {
		path: `champions/${champion.id}.png`,
		url: new URL(
			`/${version}/${gameData}/default/v1/champion-icons/${champion.key}.png`,
			communityDragon,
		),
		limit: maxImageBytes,
	};
}

/** One champion's full game data, read only to find its base skin art. */
export function championDataFile(
	version: string,
	champion: Pick<LocalizedChampionAsset, "key">,
): AssetFile {
	return {
		path: `upstream/champions/${champion.key}.json`,
		url: new URL(
			`/${version}/${gameData}/default/v1/champions/${champion.key}.json`,
			communityDragon,
		),
		limit: maxChampionDataBytes,
	};
}

export function tilePath(champion: Pick<LocalizedChampionAsset, "id">) {
	return `tiles/${champion.id}.jpg`;
}

// Upstream folder and file names vary in case and name (XinZhaoRework, Skin0),
// so only their shape is fixed; the champion folder must be the champion's.
const tilePattern =
	/^\/lol-game-data\/assets\/assets\/characters\/([a-z0-9]{1,64})\/skins\/(base|skin0)\/images\/([a-z0-9]{1,64})_splash_tile_0\.jpg$/;

/**
 * The base skin's square splash tile (380×380 JPEG) named by the champion's
 * untrusted game data, or undefined when the data does not match the shape
 * CommunityDragon serves.
 */
export function tileFile(
	version: string,
	champion: Pick<LocalizedChampionAsset, "id" | "key">,
	data: unknown,
): AssetFile | undefined {
	if (!isRecord(data) || data.id !== champion.key) return undefined;
	const skin = Array.isArray(data.skins) ? data.skins[0] : undefined;
	if (
		!isRecord(skin) ||
		skin.isBase !== true ||
		skin.id !== champion.key * 1000 ||
		typeof skin.tilePath !== "string" ||
		skin.tilePath.length > 256
	)
		return undefined;
	const match = tilePattern.exec(skin.tilePath.toLowerCase());
	if (!match || match[1] !== champion.id.toLowerCase()) return undefined;
	const [, folder, variant, name] = match;
	return {
		path: tilePath(champion),
		url: new URL(
			`/${version}/${gameData}/default/assets/characters/${folder}/skins/${variant}/images/${name}_splash_tile_0.jpg`,
			communityDragon,
		),
		limit: maxImageBytes,
		check: (bytes) => sniffImageMime(bytes) === "image/jpeg",
	};
}

export function splashPath(champion: Pick<LocalizedChampionAsset, "id">) {
	return `splashes/${champion.id}.jpg`;
}

const splashPattern =
	/^\/lol-game-data\/assets\/assets\/characters\/([a-z0-9]{1,64})\/skins\/(base|skin0)\/images\/([a-z0-9]{1,64})_splash_centered_0\.jpg$/;

/**
 * The base skin's centred landscape splash (1280×720 JPEG, #494) named by the
 * champion's untrusted game data, or undefined when the data does not match
 * the shape CommunityDragon serves. Same checks and size cap as the tile.
 */
export function splashFile(
	version: string,
	champion: Pick<LocalizedChampionAsset, "id" | "key">,
	data: unknown,
): AssetFile | undefined {
	if (!isRecord(data) || data.id !== champion.key) return undefined;
	const skin = Array.isArray(data.skins) ? data.skins[0] : undefined;
	if (
		!isRecord(skin) ||
		skin.isBase !== true ||
		skin.id !== champion.key * 1000 ||
		typeof skin.splashPath !== "string" ||
		skin.splashPath.length > 256
	)
		return undefined;
	const match = splashPattern.exec(skin.splashPath.toLowerCase());
	if (!match || match[1] !== champion.id.toLowerCase()) return undefined;
	const [, folder, variant, name] = match;
	return {
		path: splashPath(champion),
		url: new URL(
			`/${version}/${gameData}/default/assets/characters/${folder}/skins/${variant}/images/${name}_splash_centered_0.jpg`,
			communityDragon,
		),
		limit: maxImageBytes,
		check: (bytes) => sniffImageMime(bytes) === "image/jpeg",
	};
}

export function ultPath(champion: Pick<LocalizedChampionAsset, "id">) {
	return `ults/${champion.id}.png`;
}

const ultPattern =
	/^\/lol-game-data\/assets\/assets\/characters\/([a-z0-9]{1,64})\/hud\/icons2d\/([a-z0-9_]{1,64})\.png$/;

/** The champion's R in its untrusted game data, or undefined. */
function rSpell(
	champion: Pick<LocalizedChampionAsset, "key">,
	data: unknown,
): unknown {
	if (!isRecord(data) || data.id !== champion.key) return undefined;
	return Array.isArray(data.spells)
		? data.spells.find((entry) => isRecord(entry) && entry.spellKey === "r")
		: undefined;
}

/**
 * The champion's R icon (64×64 PNG, #1183) named by its untrusted game data,
 * or undefined when the data does not match the shape CommunityDragon serves.
 * Same folder rule and size cap as the tile.
 */
export function ultFile(
	version: string,
	champion: Pick<LocalizedChampionAsset, "id" | "key">,
	data: unknown,
): AssetFile | undefined {
	const spell = rSpell(champion, data);
	if (
		!isRecord(spell) ||
		typeof spell.abilityIconPath !== "string" ||
		spell.abilityIconPath.length > 256
	)
		return undefined;
	const match = ultPattern.exec(spell.abilityIconPath.toLowerCase());
	if (!match || match[1] !== champion.id.toLowerCase()) return undefined;
	const [, folder, name] = match;
	return {
		path: ultPath(champion),
		url: new URL(
			`/${version}/${gameData}/default/assets/characters/${folder}/hud/icons2d/${name}.png`,
			communityDragon,
		),
		limit: maxImageBytes,
		check: isPng,
	};
}

export function parseChampionSummary(
	catalog: unknown,
): LocalizedChampionAsset[] {
	if (
		!Array.isArray(catalog) ||
		!catalog.length ||
		catalog.length > maxAssetChampions
	)
		throw new Error("Invalid champion count");

	const champions: LocalizedChampionAsset[] = [];
	for (const entry of catalog) {
		if (!isRecord(entry)) throw new Error("Invalid champion summary entry");
		if (entry.id === -1 && entry.alias === "None") continue;
		// CommunityDragon also lists Jade variants with a separate ID range.
		if (
			typeof entry.id === "number" &&
			Number.isInteger(entry.id) &&
			entry.id >= 60000 &&
			entry.id < 61000 &&
			typeof entry.alias === "string" &&
			/^Jade_[A-Za-z0-9]{1,59}$/.test(entry.alias)
		)
			continue;
		const id = championAssetIdSchema.parse(entry.alias);
		const key = localizedChampionAssetSchema.shape.key.parse(entry.id);
		const classes = championAssetClassesSchema.safeParse(entry.roles);
		if (!classes.success) continue;
		if (
			entry.squarePortraitPath !==
			`/lol-game-data/assets/v1/champion-icons/${key}.png`
		)
			throw new Error("Invalid champion portrait path");
		champions.push(
			localizedChampionAssetSchema.parse({
				id,
				key,
				name: entry.name,
				title: entry.description,
				classes: classes.data,
			}),
		);
	}
	return localizedChampionCatalogSchema.parse(
		champions.sort((a, b) => a.key - b.key),
	);
}

export function mergeChampionCatalogs(
	english: LocalizedChampionAsset[],
	spanish: LocalizedChampionAsset[],
) {
	const byKey = new Map(spanish.map((entry) => [entry.key, entry]));
	if (english.length !== spanish.length)
		throw new Error("Champion catalogs disagree");
	return championCatalogSchema.parse(
		english.map((en) => {
			const es = byKey.get(en.key);
			if (
				!es ||
				es.id !== en.id ||
				es.classes.length !== en.classes.length ||
				en.classes.some((role) => !es.classes.includes(role))
			)
				throw new Error("Champion catalogs disagree");
			return {
				id: en.id,
				key: en.key,
				names: { en: en.name, es: es.name },
				titles: { en: en.title, es: es.title },
				classes: en.classes,
			};
		}),
	);
}

/** The cached ultimate names (#1288): a file of its own beside the catalog. */
export const ultimateNamesPath = "catalog/ultimates.json";

/**
 * One champion's game data in Spanish, read only for its ultimate's name
 * (#1288). The English name comes from the file of the art (`default`).
 */
export function spanishChampionDataFile(
	version: string,
	champion: Pick<LocalizedChampionAsset, "key">,
): AssetFile {
	return {
		path: `upstream/champions/es/${champion.key}.json`,
		url: new URL(
			`/${version}/${gameData}/${championLocales.es}/v1/champions/${champion.key}.json`,
			communityDragon,
		),
		limit: maxChampionDataBytes,
	};
}

/** The R spell's name in the champion's untrusted game data, or undefined. */
export function ultimateName(
	champion: Pick<LocalizedChampionAsset, "key">,
	data: unknown,
): string | undefined {
	const spell = rSpell(champion, data);
	const name = isRecord(spell) ? spell.name : undefined;
	return localizedNameSchema.shape.en.safeParse(name).data;
}
