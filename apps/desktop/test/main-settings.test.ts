import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	defaultMainSettings,
	type MainSettings,
} from "@rift-legends/contracts";
import { removeTemporaries } from "@rift-legends/persistence/atomic";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
	loadSettings,
	registerSettings,
	saveSettings,
	settingsFile,
} from "../src/main/settings";
import { settingsChannels } from "../src/shared/bridge";

let dir: string;
let file: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "rift-settings-"));
	file = settingsFile(dir);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const saved: MainSettings = {
	version: 1,
	window: {
		bounds: { x: 40, y: 30, width: 1400, height: 800 },
		maximized: true,
		fullScreen: false,
	},
	zoom: 110,
};

describe("plan 32, D4: settings.json in userData", () => {
	test("lives in userData", () => {
		expect(file).toBe(join(dir, "settings.json"));
	});

	test("without a file, uses the defaults", () => {
		expect(loadSettings(file)).toEqual(defaultMainSettings);
		expect(defaultMainSettings.window).toEqual({
			maximized: false,
			fullScreen: false,
		});
		expect(defaultMainSettings.zoom).toBe(100);
	});

	test("a file saved before the scale existed opens at 100 % and keeps its window", () => {
		const { zoom: _zoom, ...before } = saved;
		writeFileSync(file, JSON.stringify(before));
		expect(loadSettings(file)).toEqual({ ...saved, zoom: 100 });
	});

	test("accepts 64 KiB of valid settings but falls back one byte over", () => {
		const atLimit = JSON.stringify(saved).padEnd(64 * 1024);
		writeFileSync(file, atLimit);
		expect(loadSettings(file)).toEqual(saved);

		writeFileSync(file, `${atLimit} `);
		expect(loadSettings(file)).toEqual(defaultMainSettings);
	});

	test("reads back what it saved", () => {
		saveSettings(file, saved);
		expect(loadSettings(file)).toEqual(saved);
	});

	test.each([
		["damaged JSON", "{not json"],
		["another version", JSON.stringify({ ...saved, version: 2 })],
		["a wrong shape", JSON.stringify({ version: 1, window: "big" })],
		[
			"a bad size",
			JSON.stringify({
				...saved,
				window: {
					...saved.window,
					bounds: { x: 0, y: 0, width: -5, height: 1 },
				},
			}),
		],
		["an empty file", ""],
		["a scale that is not offered", JSON.stringify({ ...saved, zoom: 150 })],
	])("ignores %s and uses the defaults", (_name, contents) => {
		writeFileSync(file, contents);
		expect(loadSettings(file)).toEqual(defaultMainSettings);
	});

	test("ignores a directory where the file should be", () => {
		// A folder named settings.json cannot be read as a file.
		mkdirSync(file);
		expect(loadSettings(file)).toEqual(defaultMainSettings);
	});

	test("writes through a temporary file and leaves only settings.json", () => {
		saveSettings(file, saved);
		saveSettings(file, {
			...saved,
			window: { ...saved.window, maximized: false },
		});
		expect(readdirSync(dir)).toEqual(["settings.json"]);
		expect(JSON.parse(readFileSync(file, "utf8")).window.maximized).toBe(false);
	});

	test("never touches a file it did not write, even named like its temporary (#973)", () => {
		writeFileSync(`${file}.tmp`, "not ours");
		saveSettings(file, saved);
		expect(readFileSync(`${file}.tmp`, "utf8")).toBe("not ours");
		expect(readdirSync(dir).sort()).toEqual([
			"settings.json",
			"settings.json.tmp",
		]);
	});

	// #1366: a process killed while saving left its temporary in userData,
	// where nothing removed it. Main sweeps them at start, before it reads.
	test("main removes the settings temporaries a killed process left", () => {
		saveSettings(file, saved);
		const hex = "0123456789abcdef";
		const leftovers = [
			`.settings.json.${hex}.tmp`,
			`.settings.json.${hex.replace("0", "f")}.tmp-journal`,
		];
		const kept = [
			"settings.json.tmp",
			`.settings.json.${hex}.tmp.bak`,
			`.settings.json.${hex.slice(1)}.tmp`,
			`.other.json.${hex}.tmp`,
		];
		for (const name of [...leftovers, ...kept])
			writeFileSync(join(dir, name), "x");
		mkdirSync(join(dir, `.settings.json.${"a".repeat(16)}.tmp`));

		removeTemporaries(file);

		expect(readdirSync(dir).sort()).toEqual(
			["settings.json", ...kept, `.settings.json.${"a".repeat(16)}.tmp`].sort(),
		);
		expect(loadSettings(file)).toEqual(saved);
		// The first start has no userData yet.
		removeTemporaries(join(dir, "missing", "settings.json"));
	});
});

type Handler = (event: { senderFrame: unknown }, ...args: unknown[]) => unknown;
type Listener = (...args: never[]) => void;

const wide = { x: 0, y: 0, width: 1920, height: 1040 };

function setup(
	settings = defaultMainSettings,
	{
		fullScreen = false,
		maximized = false,
		workArea = wide,
		size = [1366, 768],
		tiling = false,
		visible = true,
		packaged = false,
		devTools = true,
	} = {},
) {
	const mainFrame = { id: "main" };
	const windowListeners = new Map<string, Listener[]>();
	const contentListeners = new Map<string, Listener[]>();
	const state = { fullScreen, maximized, workArea, size };
	const add =
		(map: Map<string, Listener[]>) => (name: string, listener: Listener) => {
			map.set(name, [...(map.get(name) ?? []), listener]);
		};
	const window = {
		webContents: {
			mainFrame,
			send: vi.fn(),
			on: add(contentListeners),
			setZoomFactor: vi.fn(),
			reload: vi.fn(),
			setVisualZoomLevelLimits: vi.fn(),
			toggleDevTools: vi.fn(),
		},
		setMinimumSize: vi.fn(),
		getSize: () => state.size,
		setSize: vi.fn((width: number, height: number) => {
			state.size = [width, height];
		}),
		isFullScreen: () => state.fullScreen,
		setFullScreen: vi.fn((flag: boolean) => {
			state.fullScreen = flag;
		}),
		isMaximized: () => state.maximized,
		maximize: vi.fn(() => {
			state.maximized = true;
		}),
		isVisible: () => visible,
		isDestroyed: () => false,
		show: vi.fn(),
		close: vi.fn(),
		unmaximize: vi.fn(() => {
			state.maximized = false;
		}),
		getNormalBounds: () => ({ x: 12, y: 24, width: 1300, height: 740 }),
		on: add(windowListeners),
		once: add(windowListeners),
	};
	const handlers = new Map<string, Handler>();
	const ipc = {
		handle: vi.fn((channel: string, handler: Handler) => {
			handlers.set(channel, handler);
		}),
		removeHandler: vi.fn((channel: string) => handlers.delete(channel)),
	};
	registerSettings(window as never, ipc as never, {
		file,
		settings,
		workArea: () => state.workArea,
		tiling,
		packaged,
		devTools,
	});
	const invoke = (channel: string, senderFrame: unknown, ...args: unknown[]) =>
		handlers.get(channel)?.({ senderFrame }, ...args);
	const emit = (name: string, ...args: unknown[]) => {
		for (const listener of windowListeners.get(name) ?? [])
			(listener as (...args: unknown[]) => void)(...args);
	};
	const load = () => {
		for (const listener of contentListeners.get("did-finish-load") ?? [])
			(listener as () => void)();
	};
	const key = (input: Record<string, unknown>) => {
		const event = { preventDefault: vi.fn() };
		for (const listener of contentListeners.get("before-input-event") ?? [])
			(listener as (...args: unknown[]) => void)(event, {
				type: "keyDown",
				key: "F11",
				isAutoRepeat: false,
				shift: false,
				control: false,
				alt: false,
				meta: false,
				...input,
			});
		return event;
	};
	const stored = () => JSON.parse(readFileSync(file, "utf8"));
	return {
		window,
		handlers,
		ipc,
		invoke,
		emit,
		load,
		key,
		mainFrame,
		state,
		stored,
	};
}

describe("plan 32, D2: full screen", () => {
	test("exposes settings:get, settings:set and settings:reset to the main frame only", async () => {
		const { invoke, mainFrame, handlers } = setup();
		expect([...handlers.keys()].sort()).toEqual(
			[
				settingsChannels.get,
				settingsChannels.set,
				settingsChannels.reset,
			].sort(),
		);
		expect(await invoke(settingsChannels.get, mainFrame)).toEqual({
			fullScreen: false,
			scale: 100,
			availableScales: [90, 100, 110, 125],
		});
		expect(() => invoke(settingsChannels.get, { id: "frame" })).toThrow(
			/main frame/,
		);
		expect(() =>
			invoke(settingsChannels.set, { id: "frame" }, { fullScreen: true }),
		).toThrow(/main frame/);
	});

	test("settings:set switches to full screen and back", () => {
		const { invoke, mainFrame, window } = setup();
		invoke(settingsChannels.set, mainFrame, { fullScreen: true });
		expect(window.setFullScreen).toHaveBeenLastCalledWith(true);
		invoke(settingsChannels.set, mainFrame, { fullScreen: false });
		expect(window.setFullScreen).toHaveBeenLastCalledWith(false);
	});

	test.each([
		[{ fullScreen: "yes" }],
		[{ bounds: { x: 0, y: 0, width: 1, height: 1 } }],
		["fullScreen"],
		[null],
	])("settings:set rejects %j", (patch) => {
		const { invoke, mainFrame, window } = setup();
		expect(() => invoke(settingsChannels.set, mainFrame, patch)).toThrow();
		expect(window.setFullScreen).not.toHaveBeenCalled();
	});

	test("F11 toggles full screen and the page never sees it", () => {
		const { key, window } = setup();
		const first = key({});
		expect(window.setFullScreen).toHaveBeenLastCalledWith(true);
		expect(first.preventDefault).toHaveBeenCalledOnce();
		key({});
		expect(window.setFullScreen).toHaveBeenLastCalledWith(false);
	});

	test.each([
		[{ type: "keyUp" }],
		[{ isAutoRepeat: true }],
		[{ control: true }],
		[{ alt: true }],
		[{ key: "F10" }],
	])("ignores %j", (input) => {
		const { key, window } = setup();
		const event = key(input);
		expect(window.setFullScreen).not.toHaveBeenCalled();
		expect(event.preventDefault).not.toHaveBeenCalled();
	});

	test("entering and leaving full screen tells the page and is remembered", () => {
		const { emit, window, state, stored } = setup();
		state.fullScreen = true;
		emit("enter-full-screen");
		expect(window.webContents.send).toHaveBeenLastCalledWith(
			settingsChannels.changed,
			expect.objectContaining({ fullScreen: true }),
		);
		expect(stored().window.fullScreen).toBe(true);
		state.fullScreen = false;
		emit("leave-full-screen");
		expect(window.webContents.send).toHaveBeenLastCalledWith(
			settingsChannels.changed,
			expect.objectContaining({ fullScreen: false }),
		);
		expect(stored().window.fullScreen).toBe(false);
	});

	test("removes its handlers when the window closes", () => {
		const { emit, handlers } = setup();
		emit("closed");
		expect(handlers.size).toBe(0);
	});
});

describe("#1325: browser shortcuts in packaged builds", () => {
	const shortcuts = [
		["Ctrl+Shift+I", { key: "I", control: true, shift: true }],
		["Ctrl+Shift+J", { key: "J", control: true, shift: true }],
		["Ctrl+Shift+C", { key: "C", control: true, shift: true }],
		["F12", { key: "F12" }],
		["Ctrl+R", { key: "r", control: true }],
		["Ctrl+Shift+R", { key: "R", control: true, shift: true }],
		["F5", { key: "F5" }],
		["Ctrl+F5", { key: "F5", control: true }],
		["Ctrl+=", { key: "=", control: true }],
		["Ctrl++", { key: "+", control: true, shift: true }],
		["Ctrl+-", { key: "-", control: true }],
		["Ctrl+0", { key: "0", control: true }],
	] as const;

	test.each(shortcuts)("blocks %s", (_name, input) => {
		const { key, window } = setup(defaultMainSettings, {
			packaged: true,
			devTools: false,
		});
		const event = key(input);
		expect(event.preventDefault).toHaveBeenCalledOnce();
		expect(window.webContents.toggleDevTools).not.toHaveBeenCalled();
		expect(window.webContents.reload).not.toHaveBeenCalled();
		expect(window.setFullScreen).not.toHaveBeenCalled();
	});

	test.each(shortcuts)("leaves %s alone in development", (_name, input) => {
		const { key } = setup();
		expect(key(input).preventDefault).not.toHaveBeenCalled();
	});

	test("F11 still toggles full screen", () => {
		const { key, window } = setup(defaultMainSettings, {
			packaged: true,
			devTools: false,
		});
		expect(key({}).preventDefault).toHaveBeenCalledOnce();
		expect(window.setFullScreen).toHaveBeenLastCalledWith(true);
	});

	test.each([
		["a letter", { key: "r" }],
		["Ctrl+A", { key: "a", control: true }],
		["Alt+B", { key: "b", alt: true }],
		["a digit", { key: "0" }],
		["Escape", { key: "Escape" }],
	])("lets %s through to the page", (_name, input) => {
		const { key } = setup(defaultMainSettings, {
			packaged: true,
			devTools: false,
		});
		expect(key(input).preventDefault).not.toHaveBeenCalled();
	});

	test.each([
		["Ctrl+Q", { key: "q", control: true }],
		["Ctrl+W", { key: "w", control: true }],
	])("%s closes the window, like its X", (_name, input) => {
		const { key, window } = setup(defaultMainSettings, {
			packaged: true,
			devTools: false,
		});
		key(input);
		expect(window.close).toHaveBeenCalledOnce();
	});

	test("fixes the visual zoom, so pinching does not zoom", () => {
		const { window } = setup(defaultMainSettings, { packaged: true });
		expect(window.webContents.setVisualZoomLevelLimits).toHaveBeenCalledWith(
			1,
			1,
		);
	});

	test("the interface scale still applies", () => {
		const { invoke, load, mainFrame, window } = setup(defaultMainSettings, {
			packaged: true,
			devTools: false,
		});
		load();
		expect(window.webContents.setZoomFactor).toHaveBeenLastCalledWith(1);
		invoke(settingsChannels.set, mainFrame, { scale: 110 });
		expect(window.webContents.setZoomFactor).toHaveBeenLastCalledWith(1.1);
	});

	test.each([
		["Ctrl+Shift+I", { key: "I", control: true, shift: true }],
		["F12", { key: "F12" }],
	])("with --devtools, %s opens the DevTools", (_name, input) => {
		const { key, window } = setup(defaultMainSettings, {
			packaged: true,
			devTools: true,
		});
		expect(key(input).preventDefault).toHaveBeenCalledOnce();
		expect(window.webContents.toggleDevTools).toHaveBeenCalledOnce();
	});
});

describe("plan 32, D3: the window remembers its size, position and maximized state", () => {
	test("closing saves the normal bounds, maximized and full screen", () => {
		const { emit, state, stored } = setup();
		state.maximized = true;
		emit("close");
		expect(stored()).toEqual({
			version: 1,
			window: {
				bounds: { x: 12, y: 24, width: 1300, height: 740 },
				maximized: true,
				fullScreen: false,
			},
			zoom: 100,
		});
	});

	test("a saved maximized window opens maximized", () => {
		const { window } = setup(saved);
		expect(window.maximize).toHaveBeenCalledOnce();
	});

	// #933: maximizing a hidden window would show it before it paints.
	test("a saved maximized window that opens hidden maximizes when it shows", () => {
		const { window, emit } = setup(saved, { visible: false });
		expect(window.maximize).not.toHaveBeenCalled();
		emit("ready-to-show");
		expect(window.maximize).toHaveBeenCalledOnce();
		expect(window.show).toHaveBeenCalledOnce();
	});

	test("a saved normal window is not maximized", () => {
		const { window } = setup({
			...saved,
			window: { ...saved.window, maximized: false },
		});
		expect(window.maximize).not.toHaveBeenCalled();
	});

	// #787: Hyprland reports its tiling as maximized.
	test("on a tiling desktop, the tiling is not saved as maximized", () => {
		const { emit, state, stored } = setup(defaultMainSettings, {
			tiling: true,
		});
		state.maximized = true;
		emit("close");
		expect(stored().window).toEqual({
			bounds: { x: 12, y: 24, width: 1300, height: 740 },
			maximized: false,
			fullScreen: false,
		});
	});

	test("on a tiling desktop, a file saved maximized does not maximize", () => {
		const { window } = setup(saved, { tiling: true });
		expect(window.maximize).not.toHaveBeenCalled();
	});

	test("a write that fails does not stop the window from closing", () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		const { emit } = setup();
		rmSync(dir, { recursive: true });
		expect(() => emit("close")).not.toThrow();
		expect(error).toHaveBeenCalled();
		error.mockRestore();
	});
});

describe("plan 32, D1: interface scale", () => {
	test("each load of the page applies the saved scale", () => {
		const { window, load } = setup({ ...defaultMainSettings, zoom: 125 });
		load();
		expect(window.webContents.setZoomFactor).toHaveBeenLastCalledWith(1.25);
		load();
		expect(window.webContents.setZoomFactor).toHaveBeenCalledTimes(2);
	});

	test("settings:set applies the scale at once, grows the minimum and is remembered", () => {
		const { invoke, mainFrame, window, stored } = setup();
		invoke(settingsChannels.set, mainFrame, { scale: 125 });
		expect(window.webContents.setZoomFactor).toHaveBeenLastCalledWith(1.25);
		expect(window.setMinimumSize).toHaveBeenLastCalledWith(1600, 900);
		expect(window.setSize).toHaveBeenLastCalledWith(1600, 900);
		expect(window.webContents.send).toHaveBeenLastCalledWith(
			settingsChannels.changed,
			{
				fullScreen: false,
				scale: 125,
				availableScales: [90, 100, 110, 125],
			},
		);
		expect(stored().zoom).toBe(125);
		invoke(settingsChannels.set, mainFrame, { scale: 90 });
		expect(window.webContents.setZoomFactor).toHaveBeenLastCalledWith(0.9);
		expect(window.setMinimumSize).toHaveBeenLastCalledWith(1152, 648);
		expect(stored().zoom).toBe(90);
	});

	test("a window already big enough keeps its size", () => {
		const { invoke, mainFrame, window } = setup(defaultMainSettings, {
			size: [1700, 950],
		});
		invoke(settingsChannels.set, mainFrame, { scale: 125 });
		expect(window.setSize).not.toHaveBeenCalled();
	});

	test("a maximized window is not resized", () => {
		const { invoke, mainFrame, window } = setup(defaultMainSettings, {
			maximized: true,
		});
		invoke(settingsChannels.set, mainFrame, { scale: 125 });
		expect(window.setMinimumSize).toHaveBeenLastCalledWith(1600, 900);
		expect(window.setSize).not.toHaveBeenCalled();
	});

	test("on a small screen, the scales that do not fit are left out and refused", async () => {
		const { invoke, mainFrame, window } = setup(defaultMainSettings, {
			workArea: { x: 0, y: 0, width: 1366, height: 728 },
		});
		expect(await invoke(settingsChannels.get, mainFrame)).toMatchObject({
			availableScales: [90, 100],
		});
		expect(() =>
			invoke(settingsChannels.set, mainFrame, { scale: 110 }),
		).toThrow(/fit/);
		expect(window.webContents.setZoomFactor).not.toHaveBeenCalled();
	});

	test.each([[{ scale: 150 }], [{ scale: "125" }], [{ scale: 1.25 }]])(
		"settings:set rejects %j",
		(patch) => {
			const { invoke, mainFrame, window } = setup();
			expect(() => invoke(settingsChannels.set, mainFrame, patch)).toThrow();
			expect(window.webContents.setZoomFactor).not.toHaveBeenCalled();
		},
	);
});

describe("plan 32, C4: settings:reset", () => {
	test("goes back to window mode, not maximized and 100 %, and is remembered", () => {
		const { invoke, mainFrame, window, stored } = setup(saved, {
			fullScreen: true,
			maximized: true,
		});
		invoke(settingsChannels.reset, mainFrame);
		expect(window.setFullScreen).toHaveBeenLastCalledWith(false);
		expect(window.unmaximize).toHaveBeenCalledOnce();
		expect(window.webContents.setZoomFactor).toHaveBeenLastCalledWith(1);
		expect(window.setMinimumSize).toHaveBeenLastCalledWith(1280, 720);
		expect(stored()).toMatchObject({
			window: { maximized: false, fullScreen: false },
			zoom: 100,
		});
		expect(window.webContents.send).toHaveBeenLastCalledWith(
			settingsChannels.changed,
			{ fullScreen: false, scale: 100, availableScales: [90, 100, 110, 125] },
		);
		// Main reloads: it blocks the page's own navigations (window.ts).
		expect(window.webContents.reload).toHaveBeenCalledOnce();
	});

	test("a window already at its defaults stays as it is", () => {
		const { invoke, mainFrame, window } = setup();
		invoke(settingsChannels.reset, mainFrame);
		expect(window.setFullScreen).not.toHaveBeenCalled();
		expect(window.unmaximize).not.toHaveBeenCalled();
		expect(window.setSize).not.toHaveBeenCalled();
		expect(window.webContents.reload).toHaveBeenCalledOnce();
	});

	test("on a screen too small for 100 %, it takes the largest scale that fits", () => {
		const { invoke, mainFrame, window } = setup(
			{ ...defaultMainSettings, zoom: 90 },
			{ workArea: { x: 0, y: 0, width: 1200, height: 700 }, size: [1152, 648] },
		);
		invoke(settingsChannels.reset, mainFrame);
		expect(window.webContents.setZoomFactor).toHaveBeenLastCalledWith(0.9);
	});

	test("on a screen where no scale fits, it goes back to 100 % and reloads (#792)", () => {
		const { invoke, mainFrame, window, stored } = setup(
			{ ...defaultMainSettings, zoom: 90 },
			{ workArea: { x: 0, y: 0, width: 1024, height: 720 }, size: [1024, 720] },
		);
		invoke(settingsChannels.reset, mainFrame);
		expect(window.webContents.setZoomFactor).toHaveBeenLastCalledWith(1);
		expect(stored()).toMatchObject({ zoom: 100 });
		expect(window.webContents.reload).toHaveBeenCalledOnce();
	});

	test("refuses a frame that is not the main one", () => {
		const { invoke, window } = setup(saved, { fullScreen: true });
		expect(() => invoke(settingsChannels.reset, { id: "frame" })).toThrow(
			/main frame/,
		);
		expect(window.setFullScreen).not.toHaveBeenCalled();
		expect(window.webContents.reload).not.toHaveBeenCalled();
	});
});
