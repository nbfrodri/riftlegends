import type {
	AssetProgress,
	AssetStatus,
	CachedItems,
	CareerBackup,
	CareerEntry,
	CareerHealth,
	ChampionCatalog,
	CoreError,
	CoreModule,
	DisplaySettings,
	DisplaySettingsPatch,
	Response,
} from "@rift-legends/contracts";
import type { CachedSounds } from "./sounds";

export const pingChannel = "riftlegends:ping";
export const systemLocaleChannel = "app:system-locale";

/** IPC channels between the renderer and the core (plan 04). */
export const coreChannels = {
	open: "core:open",
	send: "core:send",
	query: "core:query",
	end: "core:end",
	facts: "core:facts",
} as const;

/** The career library, through the core (plan 28). */
export const careerChannels = {
	library: "careers:library",
	export: "careers:export",
	import: "careers:import",
} as const;

/** The careers saved in `userData/careers`; the renderer only names ids. */
export interface CareersApi {
	/** Every career, the last opened first (L1). */
	list(): Promise<{ ok: true; careers: CareerEntry[] } | Failure>;
	/** Deletes a closed career with its journals and its backups (B6). */
	remove(id: string): Promise<{ ok: true } | Failure>;
	/** The copies of a career it may restore, the last saved first (B4, B5). */
	backups(id: string): Promise<{ ok: true; backups: CareerBackup[] } | Failure>;
	/** What a restore would do with the current career, which it reads (#1948). */
	check(id: string): Promise<{ ok: true; health: CareerHealth } | Failure>;
	/** Puts the copy `copy` in the career's place; the career becomes the safety copy. */
	restore(id: string, copy: string): Promise<{ ok: true } | Failure>;
	/** Main's save dialog, then a `.rlcareer` copy of the career (X1). */
	export(id: string): Promise<{ ok: true; canceled: boolean } | Failure>;
	/** Main's open dialog, then the chosen file as a new career (X2). */
	import(): Promise<
		| { ok: true; canceled: true }
		| { ok: true; canceled: false; id: string }
		| Failure
	>;
}

export const assetChannels = {
	status: "assets:status",
	sync: "assets:sync",
	champions: "assets:champions",
	items: "assets:items",
	teamLogos: "assets:teamLogos",
	playerPhotos: "assets:playerPhotos",
	leagueLogos: "assets:leagueLogos",
	sounds: "assets:sounds",
	size: "assets:size",
	clear: "assets:clear",
	progress: "assets:progress",
	teamLogosChanged: "assets:teamLogosChanged",
	playerPhotosChanged: "assets:playerPhotosChanged",
} as const;

export interface AssetsApi {
	status(): Promise<AssetStatus>;
	sync(): Promise<AssetStatus>;
	/** The verified active champion catalog, or null before one is available. */
	champions(): Promise<ChampionCatalog | null>;
	/** The active patch's real items by id (#1527): names and whether the icon is cached. */
	items(): Promise<CachedItems>;
	/** Team id to `rift-asset://` URL of each verified team logo on disk. */
	teamLogos(): Promise<Record<string, string>>;
	/** Synchronizes the photo cache and returns verified URLs by player id. */
	playerPhotos(): Promise<Record<string, string>>;
	/** League or event id to the URL of its verified logo on disk. */
	leagueLogos(): Promise<Record<string, string>>;
	/** Bytes of each verified official draft sound; missing ones use the fallback. */
	sounds(): Promise<CachedSounds>;
	/** Bytes the cache takes on disk, or null when it cannot be measured. */
	size(): Promise<number | null>;
	/** Deletes the cache but the champion catalog (#748) once no download runs. */
	clear(): Promise<AssetStatus>;
	subscribe(listener: (progress: AssetProgress) => void): () => void;
	/** Main finished a team or league logo sync: read both logo maps again. */
	subscribeTeamLogos(listener: () => void): () => void;
	subscribePlayerPhotos(listener: () => void): () => void;
}

export const windowChannels = {
	minimize: "window:minimize",
	toggleMaximize: "window:toggle-maximize",
	close: "window:close",
	isMaximized: "window:is-maximized",
	canMinimize: "window:can-minimize",
	maximizedChange: "window:maximized-change",
} as const;

export interface WindowControls {
	minimize(): Promise<void>;
	toggleMaximize(): Promise<void>;
	close(): Promise<void>;
	isMaximized(): Promise<boolean>;
	/** False on window managers that ignore minimize requests (tiling Wayland compositors). */
	canMinimize(): Promise<boolean>;
	onMaximizedChange(listener: (maximized: boolean) => void): () => void;
}

/** Settings kept by main in `userData/settings.json` (plan 32). */
export const settingsChannels = {
	get: "settings:get",
	set: "settings:set",
	reset: "settings:reset",
	changed: "settings:changed",
} as const;

export interface SettingsApi {
	get(): Promise<DisplaySettings>;
	/** Main applies it and announces the result through `subscribe`. */
	set(patch: DisplaySettingsPatch): Promise<void>;
	/** Window mode, not maximized and 100 %, then reloads the page (plan 32, C4). */
	reset(): Promise<void>;
	/** Every change, including F11, the scale and the window manager's own. */
	subscribe(listener: (settings: DisplaySettings) => void): () => void;
}

/** A fact as the core emits it; its other keys depend on its `type`. */
export type CoreFact = { readonly type: string; readonly position: number } & {
	readonly [key: string]: unknown;
};

type Failure = { ok: false; error: CoreError };

/** A command envelope; `packages/contracts` validates it in the core. */
export interface CoreCommand {
	readonly v: number;
	readonly kind: string;
	readonly sessionId: number;
	readonly expectedPosition: number;
	readonly payload: unknown;
}

interface CoreQuery {
	readonly v: number;
	readonly kind: string;
	readonly sessionId: number;
	readonly params: unknown;
}

/** The renderer's only way to talk to the core (plan 04, R1). */
export interface CoreApi {
	/** A session of `module`: all its messages go to that module (plan 13). */
	open(module: CoreModule): Promise<{ ok: true; sessionId: number } | Failure>;
	send(command: CoreCommand): Promise<Response<CoreFact>>;
	query(query: CoreQuery): Promise<{ ok: true; view: unknown } | Failure>;
	/**
	 * Ends a session: the core forgets it and a career's file closes, so the
	 * career can be deleted (plan 14, M5).
	 */
	end(sessionId: number): Promise<{ ok: true } | Failure>;
	/** Facts of every accepted command, in order. Returns the unsubscribe. */
	subscribe(listener: (facts: readonly CoreFact[]) => void): () => void;
}

export interface RiftLegendsAPI {
	ping(): Promise<"pong">;
	/** The system locale reported by Electron (`app.getLocale()`), e.g. "es-ES". */
	systemLocale(): Promise<string>;
	window: WindowControls;
	core: CoreApi;
	careers: CareersApi;
	assets: AssetsApi;
	settings: SettingsApi;
}

declare global {
	interface Window {
		readonly riftlegends: RiftLegendsAPI;
	}
}
