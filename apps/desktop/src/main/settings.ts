import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
	type DisplaySettings,
	defaultMainSettings,
	displaySettingsPatchSchema,
	fitScale,
	MAIN_SETTINGS_VERSION,
	type MainSettings,
	mainSettingsSchema,
	minimumWindowSize,
	type Rectangle,
	scalesThatFit,
	type UiScale,
} from "@rift-legends/contracts";
import { writeAtomic } from "@rift-legends/persistence/atomic";
import type { BrowserWindow, IpcMain } from "electron";
import { settingsChannels } from "../shared/bridge";
import { revealWindow } from "./window";

// Plan 32: what Electron needs before the page loads lives in main, in
// `userData/settings.json`. The file is tiny, so it is read and written
// synchronously: the window needs it to open, and closing must not lose it.

export const settingsFile = (userData: string) =>
	join(userData, "settings.json");

// Leave room for growth beyond a few KiB while keeping startup reads small.
const MAX_SETTINGS_BYTES = 64 * 1024;

/** Missing, oversized, damaged or foreign files give the defaults (D4). */
export function loadSettings(file: string): MainSettings {
	try {
		if (statSync(file).size > MAX_SETTINGS_BYTES) return defaultMainSettings;
		const parsed = mainSettingsSchema.safeParse(
			JSON.parse(readFileSync(file, "utf8")),
		);
		return parsed.success ? parsed.data : defaultMainSettings;
	} catch {
		return defaultMainSettings;
	}
}

/** Written atomically (#973), so a crash never leaves half a file. */
export function saveSettings(file: string, settings: MainSettings): void {
	writeAtomic(file, (temporary) =>
		writeFileSync(temporary, JSON.stringify(settings)),
	);
}

type SettingsWindow = Pick<
	BrowserWindow,
	| "isFullScreen"
	| "setFullScreen"
	| "isMaximized"
	| "maximize"
	| "unmaximize"
	| "isVisible"
	| "isDestroyed"
	| "show"
	| "getNormalBounds"
	| "getSize"
	| "setSize"
	| "setMinimumSize"
	| "on"
	| "once"
	| "close"
> & {
	webContents: Pick<
		BrowserWindow["webContents"],
		| "mainFrame"
		| "send"
		| "on"
		| "setZoomFactor"
		| "reload"
		| "setVisualZoomLevelLimits"
		| "toggleDevTools"
	>;
};

type KeyInput = Pick<
	Electron.Input,
	"key" | "shift" | "control" | "alt" | "meta"
>;

const isDevToolsKey = ({ key, control, meta, shift }: KeyInput) =>
	key === "F12" ||
	((control || meta) && shift && ["i", "j", "c"].includes(key.toLowerCase()));

/** Ctrl+Q and Ctrl+W quit by the window's X, so the career closes clean (#862). */
const isCloseKey = ({ key, control, meta, shift, alt }: KeyInput) =>
	(control || meta) && !shift && !alt && ["q", "w"].includes(key.toLowerCase());

/** Reload and the browser zoom, which would skip the interface scale (#1325). */
const isBrowserKey = ({ key, control, meta }: KeyInput) =>
	key === "F5" ||
	((control || meta) &&
		(key.toLowerCase() === "r" || ["=", "+", "-", "_", "0"].includes(key)));

/**
 * `settings:get` and `settings:set` for the main frame, F11 to switch full
 * screen, the interface scale, and the settings saved on every change and on
 * close. `workArea` is the work area of the screen the window is on. On a
 * `tiling` desktop the compositor's tiling looks maximized, so maximized is
 * neither saved nor restored there (#787). A window that opened hidden shows
 * once its page has painted (#933). A `packaged` build blocks the browser
 * shortcuts (reload, zoom and DevTools) but keeps Ctrl+Q and Ctrl+W, which
 * close the window like its X; with `devTools` its keys open them (#1325).
 */
export function registerSettings(
	window: SettingsWindow,
	ipc: Pick<IpcMain, "handle" | "removeHandler">,
	{
		file,
		settings,
		workArea,
		tiling = false,
		packaged = false,
		devTools = true,
	}: {
		file: string;
		settings: MainSettings;
		workArea: () => Rectangle;
		tiling?: boolean;
		packaged?: boolean;
		devTools?: boolean;
	},
) {
	revealWindow(window, settings.window.maximized && !tiling);
	let scale = settings.zoom;

	const display = (): DisplaySettings => ({
		fullScreen: window.isFullScreen(),
		scale,
		availableScales: scalesThatFit(workArea()),
	});
	const save = () => {
		const { x, y, width, height } = window.getNormalBounds();
		try {
			saveSettings(file, {
				version: MAIN_SETTINGS_VERSION,
				window: {
					bounds: { x, y, width, height },
					maximized: !tiling && window.isMaximized(),
					fullScreen: window.isFullScreen(),
				},
				zoom: scale,
			});
		} catch (error) {
			console.error("Could not save the window settings", error);
		}
	};

	const changed = () => {
		save();
		window.webContents.send(settingsChannels.changed, display());
	};
	// D1: the layout needs 1280×720 CSS pixels, so the minimum grows with
	// the scale and a smaller normal window grows to it.
	// The scale `fitScale` picks needs no check: on a screen where none fits
	// it keeps 100 % (#788, #792).
	const setScale = (next: UiScale) => {
		scale = next;
		window.webContents.setZoomFactor(scale / 100);
		const minimum = minimumWindowSize(scale);
		window.setMinimumSize(minimum.width, minimum.height);
		const [width = 0, height = 0] = window.getSize();
		if (
			!window.isMaximized() &&
			!window.isFullScreen() &&
			(width < minimum.width || height < minimum.height)
		) {
			window.setSize(
				Math.max(width, minimum.width),
				Math.max(height, minimum.height),
			);
		}
		changed();
	};
	window.webContents.on("did-finish-load", () =>
		window.webContents.setZoomFactor(scale / 100),
	);

	const handlers = {
		[settingsChannels.get]: () => display(),
		[settingsChannels.set]: (patch: unknown) => {
			const { fullScreen, scale: next } =
				displaySettingsPatchSchema.parse(patch);
			if (next !== undefined) {
				if (!scalesThatFit(workArea()).includes(next)) {
					throw new Error(`The ${next} % scale does not fit this screen`);
				}
				setScale(next);
			}
			if (fullScreen !== undefined) window.setFullScreen(fullScreen);
		},
		// C4: the window keeps its size and position, which are not settings.
		// Main reloads the page: it blocks the page's own navigations.
		[settingsChannels.reset]: () => {
			if (window.isFullScreen()) window.setFullScreen(false);
			if (window.isMaximized()) window.unmaximize();
			setScale(fitScale(defaultMainSettings.zoom, workArea()));
			window.webContents.reload();
		},
	};
	for (const [channel, handler] of Object.entries(handlers)) {
		ipc.handle(channel, (event, ...args: unknown[]) => {
			if (event.senderFrame !== window.webContents.mainFrame) {
				throw new Error("Settings require the main frame");
			}
			return handler(args[0]);
		});
	}

	// Pinch zoom stays off; Ctrl+wheel does not zoom, because nothing handles
	// `zoom-changed`.
	if (packaged) window.webContents.setVisualZoomLevelLimits(1, 1);
	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	window.webContents.on("before-input-event", (event, input) => {
		if (packaged && input.type === "keyDown" && isDevToolsKey(input)) {
			event.preventDefault();
			if (devTools && !input.isAutoRepeat) window.webContents.toggleDevTools();
			return;
		}
		if (packaged && input.type === "keyDown" && isCloseKey(input)) {
			event.preventDefault();
			if (!input.isAutoRepeat) window.close();
			return;
		}
		if (packaged && isBrowserKey(input)) {
			event.preventDefault();
			return;
		}
		if (
			input.type !== "keyDown" ||
			input.key !== "F11" ||
			input.isAutoRepeat ||
			input.shift ||
			input.control ||
			input.alt ||
			input.meta
		)
			return;
		event.preventDefault();
		window.setFullScreen(!window.isFullScreen());
	});

	window.on("enter-full-screen", changed);
	window.on("leave-full-screen", changed);
	window.on("close", save);
	window.once("closed", () => {
		for (const channel of Object.keys(handlers)) ipc.removeHandler(channel);
	});
}
