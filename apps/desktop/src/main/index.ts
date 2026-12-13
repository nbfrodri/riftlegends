import { join } from "node:path";
import { fitScale } from "@rift-legends/contracts";
import { removeTemporaries } from "@rift-legends/persistence/atomic";
import {
	app,
	BrowserWindow,
	dialog,
	ipcMain,
	Menu,
	protocol,
	screen,
	shell,
	utilityProcess,
} from "electron";
import leagueLogos from "../../../../packages/core/content/real/leagues.json";
import teamLogos from "../../../../packages/core/content/real/logos.json";
import playerPhotos from "../../../../packages/core/content/real/photos.json";
import coreHostPath from "../core-host/index?modulePath";
import { pingChannel } from "../shared/bridge";
import { createAssetCache } from "./assets/cache";
import { registerAssetIpc } from "./assets/ipc";
import { upscaleInWorker } from "./assets/minimap-thread";
import { assetScheme, serveAsset } from "./assets/protocol";
import { championSelectSounds } from "./assets/sounds";
import { registerCareerFiles } from "./career-files";
import {
	type CoreProcess,
	createCoreBridge,
	quitAfterClosing,
} from "./core-bridge";
import { registerCoreIpc } from "./core-ipc";
import { loadSettings, registerSettings, settingsFile } from "./settings";
import { holdSingleInstance } from "./single-instance";
import { registerSystemLocale } from "./system-locale";
import {
	createMainWindowOptions,
	devToolsAllowed,
	isWayland,
	keepOpeningBounds,
	secureNavigation,
	windowPlacement,
} from "./window";
import {
	isTilingDesktop,
	registerWindowControls,
	supportsMinimize,
} from "./window-controls";

// Which real items to cache (plan 46). The file arrives with #1526: until it
// is in main, the glob finds nothing and no item is cached; then it becomes
// a plain import like the logos.
const [itemBuilds] = Object.values(
	import.meta.glob("../../../../packages/core/content/real/item-builds.json", {
		eager: true,
		import: "default",
	}),
);

protocol.registerSchemesAsPrivileged([
	{ scheme: assetScheme, privileges: { secure: true } },
]);

// #1325: a packaged build has no default menu, so none of its browser
// shortcuts; `registerSettings` blocks the rest. E2E runs the built app,
// which is not packaged, so it asks for the packaged behaviour.
const packaged = app.isPackaged || process.env.RIFT_E2E_PACKAGED === "1";
const devTools = devToolsAllowed(packaged, process.argv);
if (packaged) Menu.setApplicationMenu(null);

let mainWindow: BrowserWindow | undefined;

async function start() {
	const userData = app.getPath("userData");
	const file = settingsFile(userData);
	// What a process killed while saving left (#1366); nothing writes yet.
	// Best effort: a temporary it cannot remove never stops the window.
	removeTemporaries(file);
	const saved = loadSettings(file);
	const { bounds } = saved.window;
	// A saved scale that does not fit the screen gives way (plan 32, D1).
	const settings = {
		...saved,
		zoom: fitScale(
			saved.zoom,
			(bounds ? screen.getDisplayMatching(bounds) : screen.getPrimaryDisplay())
				.workArea,
		),
	};
	const window = new BrowserWindow(
		createMainWindowOptions(
			windowPlacement(
				settings.window,
				screen.getAllDisplays().map((display) => display.workArea),
				screen.getPrimaryDisplay().workArea,
				settings.zoom,
			),
			settings.zoom,
			// #933: hidden until its page paints, except on Wayland.
			isWayland(process.platform, process.env),
			devTools,
		),
	);
	mainWindow = window;
	window.once("closed", () => {
		mainWindow = undefined;
	});
	// Before registerSettings: its close saves the bounds this puts back.
	if (process.platform === "linux") keepOpeningBounds(window);
	registerSettings(window, ipcMain, {
		file,
		settings,
		workArea: () => screen.getDisplayMatching(window.getBounds()).workArea,
		tiling: isTilingDesktop(process.platform, process.env),
		packaged,
		devTools,
	});
	const assets = createAssetCache(userData, {
		upscale: upscaleInWorker,
		logos: teamLogos.logos,
		photos: Array.isArray(playerPhotos.photos) ? playerPhotos.photos : [],
		leagueLogos: leagueLogos.leagues,
		sounds: championSelectSounds,
		itemBuilds,
		...(process.env.RIFT_E2E_OFFLINE === "1" && {
			transport: async () => {
				throw Object.assign(new Error("Asset network unavailable"), {
					code: "ENETUNREACH",
				});
			},
		}),
	});
	const { session } = window.webContents;
	session.protocol.handle(assetScheme, (request) =>
		serveAsset(userData, request),
	);
	registerAssetIpc(window, ipcMain, assets);
	void assets.sync(true);
	session.setPermissionCheckHandler(() => false);
	session.setPermissionRequestHandler((_contents, _permission, reply) =>
		reply(false),
	);
	secureNavigation(window.webContents, shell.openExternal);
	registerWindowControls(window, ipcMain, {
		canMinimize: supportsMinimize(process.platform, process.env),
	});
	registerSystemLocale(window, ipcMain, app.getLocale());
	ipcMain.handle(pingChannel, (event): "pong" => {
		if (event.senderFrame !== window.webContents.mainFrame) {
			throw new Error("Ping requires the main frame");
		}
		return "pong";
	});
	window.once("closed", () => ipcMain.removeHandler(pingChannel));

	const core = createCoreBridge({
		spawn: () =>
			utilityProcess.fork(
				coreHostPath,
				// The core saves each career in this folder (plan 13, P9).
				[
					`--careers=${join(userData, "careers")}`,
					`--game-version=${app.getVersion()}`,
				],
				{ serviceName: "Rift Legends core" },
			) as unknown as CoreProcess,
		timeoutMs: 10_000,
	});
	registerCoreIpc(window, ipcMain, core);
	registerCareerFiles(window, ipcMain, {
		bridge: core,
		dialog,
		documents: app.getPath("documents"),
	});
	quitAfterClosing(app, core);
	// End-to-end tests drive the core from the main process.
	// E2E only (plan 04). Separate flags: the probe opens its own session,
	// which would race with a test that drives the bridge directly.
	if (process.env.RIFT_E2E_CORE === "1") {
		Object.assign(globalThis, { riftCore: core });
	}
	const query: Record<string, string> = {
		...(process.env.RIFT_E2E_PROBE === "1" && { probe: "core" }),
		// E2E only: the app with the fictional set (offline tests).
		...(process.env.RIFT_E2E_CONTENT === "fictional" && {
			content: "fictional",
		}),
		// E2E only: the AI's short fixed pause, so the suite keeps its length (#1010).
		...(process.env.RIFT_E2E_AI_PACE === "fast" && { aiPace: "fast" }),
	};

	if (import.meta.env.DEV && process.env.ELECTRON_RENDERER_URL) {
		const url = new URL(process.env.ELECTRON_RENDERER_URL);
		for (const [key, value] of Object.entries(query)) {
			url.searchParams.set(key, value);
		}
		await window.loadURL(url.toString());
	} else {
		await window.loadFile(join(__dirname, "../renderer/index.html"), {
			query,
		});
	}
}

if (holdSingleInstance(app, () => mainWindow)) {
	app.on("window-all-closed", () => app.quit());
	void app.whenReady().then(start);
}
