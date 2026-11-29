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
});

type Handler = (event: { senderFrame: unknown }, ...args: unknown[]) => unknown;
type Listener = (...args: never[]) => void;

function setup(
	settings = defaultMainSettings,
	{ fullScreen = false, maximized = false } = {},
) {
	const mainFrame = { id: "main" };
	const windowListeners = new Map<string, Listener[]>();
	const contentListeners = new Map<string, Listener[]>();
	const state = { fullScreen, maximized };
	const add =
		(map: Map<string, Listener[]>) => (name: string, listener: Listener) => {
			map.set(name, [...(map.get(name) ?? []), listener]);
		};
	const window = {
		webContents: { mainFrame, send: vi.fn(), on: add(contentListeners) },
		isFullScreen: () => state.fullScreen,
		setFullScreen: vi.fn((flag: boolean) => {
			state.fullScreen = flag;
		}),
		isMaximized: () => state.maximized,
		maximize: vi.fn(() => {
			state.maximized = true;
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
	registerSettings(window as never, ipc as never, { file, settings });
	const invoke = (channel: string, senderFrame: unknown, ...args: unknown[]) =>
		handlers.get(channel)?.({ senderFrame }, ...args);
	const emit = (name: string, ...args: unknown[]) => {
		for (const listener of windowListeners.get(name) ?? [])
			(listener as (...args: unknown[]) => void)(...args);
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
	return { window, handlers, ipc, invoke, emit, key, mainFrame, state, stored };
}

describe("plan 32, D2: full screen", () => {
	test("exposes settings:get and settings:set to the main frame only", async () => {
		const { invoke, mainFrame, handlers } = setup();
		expect([...handlers.keys()].sort()).toEqual(
			[settingsChannels.get, settingsChannels.set].sort(),
		);
		expect(await invoke(settingsChannels.get, mainFrame)).toEqual({
			fullScreen: false,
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
			{ fullScreen: true },
		);
		expect(stored().window.fullScreen).toBe(true);
		state.fullScreen = false;
		emit("leave-full-screen");
		expect(window.webContents.send).toHaveBeenLastCalledWith(
			settingsChannels.changed,
			{ fullScreen: false },
		);
		expect(stored().window.fullScreen).toBe(false);
	});

	test("removes its handlers when the window closes", () => {
		const { emit, handlers } = setup();
		emit("closed");
		expect(handlers.size).toBe(0);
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
		});
	});

	test("a saved maximized window opens maximized", () => {
		const { window } = setup(saved);
		expect(window.maximize).toHaveBeenCalledOnce();
	});

	test("a saved normal window is not maximized", () => {
		const { window } = setup({
			...saved,
			window: { ...saved.window, maximized: false },
		});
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
