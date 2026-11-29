import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
	type DisplaySettings,
	defaultMainSettings,
	displaySettingsPatchSchema,
	MAIN_SETTINGS_VERSION,
	type MainSettings,
	mainSettingsSchema,
} from "@rift-legends/contracts";
import type { BrowserWindow, IpcMain } from "electron";
import { settingsChannels } from "../shared/bridge";

// Plan 32: what Electron needs before the page loads lives in main, in
// `userData/settings.json`. The file is tiny, so it is read and written
// synchronously: the window needs it to open, and closing must not lose it.

export const settingsFile = (userData: string) =>
	join(userData, "settings.json");

/** The saved settings; a missing, damaged or foreign file gives the defaults (D4). */
export function loadSettings(file: string): MainSettings {
	try {
		const parsed = mainSettingsSchema.safeParse(
			JSON.parse(readFileSync(file, "utf8")),
		);
		return parsed.success ? parsed.data : defaultMainSettings;
	} catch {
		return defaultMainSettings;
	}
}

/** Writes a temporary file and renames it, so a crash never leaves half a file. */
export function saveSettings(file: string, settings: MainSettings): void {
	const temporary = `${file}.tmp`;
	try {
		writeFileSync(temporary, JSON.stringify(settings));
		renameSync(temporary, file);
	} finally {
		rmSync(temporary, { force: true });
	}
}

type SettingsWindow = Pick<
	BrowserWindow,
	| "isFullScreen"
	| "setFullScreen"
	| "isMaximized"
	| "maximize"
	| "getNormalBounds"
	| "on"
	| "once"
> & {
	webContents: Pick<BrowserWindow["webContents"], "mainFrame" | "send" | "on">;
};

/**
 * `settings:get` and `settings:set` for the main frame, F11 to switch full
 * screen, and the window state saved on every full screen change and on close.
 */
export function registerSettings(
	window: SettingsWindow,
	ipc: Pick<IpcMain, "handle" | "removeHandler">,
	{ file, settings }: { file: string; settings: MainSettings },
) {
	if (settings.window.maximized) window.maximize();

	const display = (): DisplaySettings => ({
		fullScreen: window.isFullScreen(),
	});
	const save = () => {
		const { x, y, width, height } = window.getNormalBounds();
		try {
			saveSettings(file, {
				version: MAIN_SETTINGS_VERSION,
				window: {
					bounds: { x, y, width, height },
					maximized: window.isMaximized(),
					fullScreen: window.isFullScreen(),
				},
			});
		} catch (error) {
			console.error("Could not save the window settings", error);
		}
	};

	const handlers = {
		[settingsChannels.get]: () => display(),
		[settingsChannels.set]: (patch: unknown) => {
			const { fullScreen } = displaySettingsPatchSchema.parse(patch);
			if (fullScreen !== undefined) window.setFullScreen(fullScreen);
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

	window.webContents.on("before-input-event", (event, input) => {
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

	const changed = () => {
		save();
		window.webContents.send(settingsChannels.changed, display());
	};
	window.on("enter-full-screen", changed);
	window.on("leave-full-screen", changed);
	window.on("close", save);
	window.once("closed", () => {
		for (const channel of Object.keys(handlers)) ipc.removeHandler(channel);
	});
}
