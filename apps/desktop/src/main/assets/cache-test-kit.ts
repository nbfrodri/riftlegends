import { type FileHandle, mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, type MockInstance, vi } from "vitest";
import { createAssetCache } from "./cache";
import type { MinimapUpscale } from "./minimap-cache";
import type { AssetTransport } from "./transport";

export const versions = "/api/versions.json";
const gameData = "plugins/rcp-be-lol-game-data/global";
export const summary = (patch: string, locale: string) =>
	`/${patch}/${gameData}/${locale}/v1/champion-summary.json`;
export const portrait = `/16.23/${gameData}/default/v1/champion-icons/103.png`;
const postgame = "plugins/rcp-fe-lol-postgame/global/default";
export const statIcons = {
	kda: `${postgame}/scoreboard-kda-icon.svg`,
	gold: `${postgame}/scoreboard-coins-icon.svg`,
	cs: `${postgame}/scoreboard-stat-switcher-minions-slain.svg`,
	damage: `${postgame}/scoreboard-sword-icon.svg`,
	vision: `${postgame}/scoreboard-stat-switcher-eye.svg`,
};
/** The client's summoner spell icons (#374), from the game data's own paths. */
const icons2d =
	"plugins/rcp-be-lol-game-data/global/default/data/spells/icons2d";
export const spellIcons = {
	barrier: `${icons2d}/summonerbarrier.png`,
	cleanse: `${icons2d}/summoner_boost.png`,
	exhaust: `${icons2d}/summoner_exhaust.png`,
	flash: `${icons2d}/summoner_flash.png`,
	ghost: `${icons2d}/summoner_haste.png`,
	heal: `${icons2d}/summoner_heal.png`,
	ignite: `${icons2d}/summonerignite.png`,
	smite: `${icons2d}/summoner_smite.png`,
	teleport: `${icons2d}/summoner_teleport_new.png`,
};
/** The kill and gold icons of the feed (#1270): match history and floating text. */
export const feedIcons = {
	kill: "plugins/rcp-fe-lol-match-history/global/default/kills.png",
	gold: "game/assets/ux/floatingtext/goldicon.png",
};
export const svg = (label: string) =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><title>${label}</title></svg>`;
export const champion = {
	id: 103,
	alias: "Ahri",
	name: "Ahri",
	description: "The Nine-Tailed Fox",
	roles: ["mage", "assassin"],
	squarePortraitPath: "/lol-game-data/assets/v1/champion-icons/103.png",
};
export const png = Buffer.from("89504e470d0a1a0a0102030405060708", "hex");
export const jpeg = Buffer.from("ffd8ffe000104a464946000101000001", "hex");
export const championData = `/16.23/${gameData}/default/v1/champions/103.json`;
export const tile = `/16.23/${gameData}/default/assets/characters/ahri/skins/base/images/ahri_splash_tile_0.jpg`;
export const splash = `/16.23/${gameData}/default/assets/characters/ahri/skins/base/images/ahri_splash_centered_0.jpg`;
const ahriSplash =
	"/lol-game-data/assets/ASSETS/Characters/Ahri/Skins/Base/Images/ahri_splash_centered_0.jpg";
/** Ahri's R icon (#1183): the game data names it under the HUD icons. */
export const ultimate = `/16.23/${gameData}/default/assets/characters/ahri/hud/icons2d/icons_ahri_r.png`;
const ahriUltimate =
	"/lol-game-data/assets/ASSETS/Characters/Ahri/HUD/Icons2D/Icons_Ahri_R.png";
/** Ahri's game data in Spanish (#1288): only the names change. */
export const spanishChampionData = `/16.23/${gameData}/es_es/v1/champions/103.json`;
export const ahriData = (
	tilePath: unknown,
	splashPath: unknown = ahriSplash,
	ultimatePath: unknown = ahriUltimate,
	ultimateName: unknown = "Spirit Rush",
) =>
	JSON.stringify({
		id: 103,
		alias: "Ahri",
		skins: [{ id: 103000, isBase: true, tilePath, splashPath }],
		spells: [
			{ spellKey: "q", name: "Orb of Deception", abilityIconPath: "/x/q.png" },
			{ spellKey: "r", name: ultimateName, abilityIconPath: ultimatePath },
		],
	});
const ahriTile =
	"/lol-game-data/assets/ASSETS/Characters/Ahri/Skins/Base/Images/ahri_splash_tile_0.jpg";
export const etag = '"assets-1"';

/** CommunityDragon's item catalog (plan 46) of the fixture's patch, by locale. */
export const itemCatalog = (locale: "default" | "es_es") =>
	`/16.23/${gameData}/${locale}/v1/items.json`;
const icons = "/lol-game-data/assets/ASSETS/Items/Icons2D";
/** Upstream items: the builds name 3031, 3075 and 3157 (`itemBuilds`). */
export const items = (spanish: boolean) => [
	{
		id: 1001,
		name: spanish ? "Botas" : "Boots",
		iconPath: `${icons}/1001_Class_T1_BootsofSpeed.png`,
	},
	{
		id: 3031,
		name: spanish ? "Filo infinito" : "Infinity Edge",
		iconPath: `${icons}/3031_Marksman_T3_InfinityEdge.png`,
	},
	// ARAM's copy of the same item: never asked for by id.
	{
		id: 223031,
		name: spanish ? "Filo infinito" : "Infinity Edge",
		iconPath: `${icons}/223031_Marksman_T3_InfinityEdge.png`,
	},
	{
		id: 3075,
		name: spanish ? "Armadura de espinas" : "Thornmail",
		iconPath: `${icons}/3075_Tank_T3_Thornmail.png`,
	},
	{
		id: 3157,
		name: spanish ? "Reloj de arena de Zhonya" : "Zhonya's Hourglass",
		iconPath: `${icons}/3157_Mage_T3_ZhonyasHourglass.png`,
	},
];
/** Where the cache downloads an item's icon from, lower-cased as served. */
export const itemIcon = (file: string) =>
	`/16.23/${gameData}/default/assets/items/icons2d/${file}`;

export function response(
	bytes: Buffer | string,
	status = 200,
	headers: Record<string, string> = {},
) {
	const buffer = Buffer.from(bytes);
	return {
		status,
		headers: { "content-length": String(buffer.length), etag, ...headers },
		body: (async function* () {
			yield buffer;
		})(),
	};
}

export function networkError(code: string) {
	return Object.assign(new Error(code), { code });
}

/** In-memory CommunityDragon plus a temporary profile for the cache tests. */
type CacheFixture = {
	profile: string;
	version: string;
	catalog: unknown[];
	versionsList: string[];
	/** The `item-builds.json` main is given (plan 46); none when undefined. */
	itemBuilds: unknown;
	requests: Array<{ url: URL; headers: Record<string, string> }>;
	override: AssetTransport | undefined;
	/** How the cache enlarges a minimap; the one of the app when absent. */
	upscale: MinimapUpscale | undefined;
	transport: AssetTransport;
	create: () => ReturnType<typeof createAssetCache>;
	source: (...parts: string[]) => string;
};

/**
 * Turns `fsync` into a no-op. It only keeps files across a power cut, which no
 * test can see, and a test file calls it about a thousand times: on a busy CI
 * disk that alone passed the 20 s limit (#832).
 */
async function skipFsync(): Promise<MockInstance> {
	const handle = await open(fileURLToPath(import.meta.url), "r");
	const fileHandle: FileHandle = Object.getPrototypeOf(handle);
	await handle.close();
	return vi.spyOn(fileHandle, "sync").mockResolvedValue(undefined);
}

export function useCacheFixture(): CacheFixture {
	let fsync: MockInstance | undefined;
	// A test that passes its time limit keeps running in the background. Its
	// requests must not reach the fixture the next test already reset (#1120).
	let generation = 0;
	const fixture: CacheFixture = {
		profile: "",
		version: "16.23",
		catalog: [],
		versionsList: [],
		itemBuilds: undefined,
		requests: [],
		override: undefined,
		upscale: undefined,
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
		transport: async (url, headers, signal) => {
			fixture.requests.push({ url, headers });
			const special = await fixture.override?.(url, headers, signal);
			if (special) return special;
			if (url.pathname === versions)
				return response(JSON.stringify(fixture.versionsList));
			if (url.pathname.endsWith("champion-summary.json")) {
				const entries = url.pathname.includes("/es_es/")
					? fixture.catalog.map((entry) =>
							entry === champion
								? { ...champion, description: "La Mujer Zorro" }
								: entry,
						)
					: fixture.catalog;
				return response(JSON.stringify(entries));
			}
			if (url.pathname.endsWith(".svg")) return response(svg("icon"));
			if (url.pathname.endsWith("/v1/items.json"))
				return response(
					JSON.stringify(items(url.pathname.includes("/es_es/"))),
				);
			if (url.pathname === spanishChampionData)
				return response(
					ahriData(ahriTile, undefined, undefined, "Impulso espiritual"),
				);
			if (url.pathname.endsWith("/v1/champions/103.json"))
				return response(ahriData(ahriTile));
			if (url.pathname.endsWith(".jpg")) return response(jpeg);
			return response(png);
		},
		create: () => {
			const mine = generation;
			return createAssetCache(fixture.profile, {
				transport: async (url, headers, signal) => {
					if (mine !== generation) throw networkError("ECONNRESET");
					return fixture.transport(url, headers, signal);
				},
				...(fixture.upscale && { upscale: fixture.upscale }),
				...(fixture.itemBuilds !== undefined && {
					itemBuilds: fixture.itemBuilds,
				}),
			});
		},
		source: (...parts: string[]) =>
			join(fixture.profile, "assets", "cdragon", ...parts),
	};

	beforeEach(async () => {
		generation++;
		fsync = await skipFsync();
		fixture.profile = await mkdtemp(join(tmpdir(), "rift-assets-"));
		fixture.version = "16.23";
		fixture.versionsList = ["16.23.1", "16.22.1"];
		fixture.catalog = [
			{ id: -1, alias: "None", roles: [] },
			champion,
			{ id: 60001, alias: "Jade_Annie", roles: ["mage"] },
			{ id: 104, alias: "Placeholder", roles: [] },
		];
		fixture.itemBuilds = undefined;
		fixture.requests = [];
		fixture.override = undefined;
		fixture.upscale = undefined;
	});
	afterEach(async () => {
		fsync?.mockRestore();
		await rm(fixture.profile, { recursive: true, force: true });
	});
	return fixture;
}
