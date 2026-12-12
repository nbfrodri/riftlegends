import { readFileSync } from "node:fs";
import {
	fitScale,
	minimumWindowSize,
	scalesThatFit,
} from "@rift-legends/contracts";
import { describe, expect, test, vi } from "vitest";
import {
	createMainWindowOptions,
	devToolsAllowed,
	isWayland,
	keepOpeningBounds,
	revealWindow,
	secureNavigation,
	windowPlacement,
} from "../src/main/window";

test("creates a frameless window", () => {
	expect(createMainWindowOptions().frame).toBe(false);
});

// #933: Electron fills a window with white until its page paints.
test("opens on the canvas colour of the theme", () => {
	const tokens = readFileSync(
		new URL("../../../packages/ui-kit/tokens.css", import.meta.url),
		"utf8",
	);
	const canvas = /--color-canvas:\s*(#[0-9a-f]{6})/i.exec(tokens)?.[1];
	expect(canvas).toBeDefined();
	expect(createMainWindowOptions().backgroundColor).toBe(canvas);
});

describe("#933: the window shows once its page has painted", () => {
	// Measured on the Windows runner: a window shown before its first frame
	// is white for 4 to 7 frames whatever its background colour.
	test("opens hidden unless told to show at once", () => {
		expect(createMainWindowOptions().show).toBe(true);
		expect(
			createMainWindowOptions({ width: 1366, height: 768 }, 100, false).show,
		).toBe(false);
	});

	// Wayland gives a hidden window no frames, so it would wait in vain; a
	// Wayland compositor shows no window before its first frame anyway.
	test.each([
		["win32", {}, false],
		["linux", { XDG_SESSION_TYPE: "x11", DISPLAY: ":0" }, false],
		["linux", { XDG_SESSION_TYPE: "wayland" }, true],
		["linux", { WAYLAND_DISPLAY: "wayland-1" }, true],
	] as const)("%s %o is Wayland: %s", (platform, env, wayland) => {
		expect(isWayland(platform, env)).toBe(wayland);
	});

	function hidden(visible = false) {
		vi.useFakeTimers();
		const listeners = new Map<string, () => void>();
		const window = {
			isVisible: vi.fn(() => visible),
			isDestroyed: () => false,
			show: vi.fn(() => {
				visible = true;
			}),
			maximize: vi.fn(() => {
				visible = true;
			}),
			once: vi.fn((name: string, listener: () => void) => {
				listeners.set(name, listener);
			}),
		};
		const paint = () => listeners.get("ready-to-show")?.();
		return { window, paint };
	}

	test("a hidden window shows on its first painted frame", () => {
		const { window, paint } = hidden();
		revealWindow(window as never, false);
		expect(window.show).not.toHaveBeenCalled();
		paint();
		expect(window.show).toHaveBeenCalledOnce();
		vi.runAllTimers();
		expect(window.show).toHaveBeenCalledOnce();
		vi.useRealTimers();
	});

	test("maximizing a hidden window shows it, so it maximizes when it shows", () => {
		const { window, paint } = hidden();
		revealWindow(window as never, true);
		expect(window.maximize).not.toHaveBeenCalled();
		paint();
		expect(window.maximize).toHaveBeenCalledOnce();
		expect(window.show).toHaveBeenCalledOnce();
		vi.useRealTimers();
	});

	test("without a painted frame it still shows after a while", () => {
		const { window } = hidden();
		revealWindow(window as never, false);
		vi.advanceTimersByTime(2999);
		expect(window.show).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(window.show).toHaveBeenCalledOnce();
		vi.useRealTimers();
	});

	test("a window already shown only maximizes", () => {
		const { window } = hidden(true);
		revealWindow(window as never, true);
		expect(window.maximize).toHaveBeenCalledOnce();
		expect(window.show).not.toHaveBeenCalled();
		vi.useRealTimers();
	});
});

test("cannot shrink below the 1280×720 minimum", () => {
	expect(createMainWindowOptions()).toMatchObject({
		minWidth: 1280,
		minHeight: 720,
	});
});

test("isolates and sandboxes the renderer without Node integration", () => {
	expect(createMainWindowOptions().webPreferences).toMatchObject({
		contextIsolation: true,
		sandbox: true,
		nodeIntegration: false,
	});
});

test("DevTools follow the devTools flag (#1325)", () => {
	expect(createMainWindowOptions().webPreferences?.devTools).toBe(true);
	expect(
		createMainWindowOptions(undefined, 100, true, false).webPreferences
			?.devTools,
	).toBe(false);
});

test.each([
	[false, [], true],
	[true, [], false],
	[true, ["--devtools"], true],
	[true, ["--devtools=1"], false],
])("packaged %s with %j allows DevTools: %s", (packaged, argv, allowed) => {
	expect(devToolsAllowed(packaged, argv)).toBe(allowed);
});

const primary = { x: 0, y: 0, width: 1920, height: 1040 };
const second = { x: 1920, y: 0, width: 2560, height: 1400 };
const normal = { maximized: false, fullScreen: false };

describe("plan 32, D3: where the window opens", () => {
	test("without a saved window, 1366×768 and centred by Electron", () => {
		expect(windowPlacement(normal, [primary], primary)).toEqual({
			width: 1366,
			height: 768,
			fullscreen: false,
		});
	});

	test("reopens with the saved size and position on a monitor that exists", () => {
		const bounds = { x: 2000, y: 80, width: 1500, height: 900 };
		expect(
			windowPlacement({ ...normal, bounds }, [primary, second], primary),
		).toEqual({ ...bounds, fullscreen: false });
	});

	test("a monitor that no longer exists: centred on the primary one", () => {
		const bounds = { x: 2000, y: 80, width: 1500, height: 900 };
		expect(windowPlacement({ ...normal, bounds }, [primary], primary)).toEqual({
			x: 210,
			y: 70,
			width: 1500,
			height: 900,
			fullscreen: false,
		});
	});

	test("never smaller than 1280×720, even if the file says so", () => {
		const bounds = { x: 100, y: 100, width: 800, height: 400 };
		expect(
			windowPlacement({ ...normal, bounds }, [primary], primary),
		).toMatchObject({ x: 100, y: 100, width: 1280, height: 720 });
	});

	test("centred on the primary monitor, it fits inside its work area", () => {
		const bounds = { x: 5000, y: 0, width: 2500, height: 1400 };
		expect(windowPlacement({ ...normal, bounds }, [primary], primary)).toEqual({
			x: 0,
			y: 0,
			width: 1920,
			height: 1040,
			fullscreen: false,
		});
	});

	test("reopens in full screen if it was closed in full screen", () => {
		expect(
			windowPlacement({ ...normal, fullScreen: true }, [primary], primary),
		).toMatchObject({ fullscreen: true });
	});

	test("the window options carry the placement", () => {
		const options = createMainWindowOptions({
			x: 10,
			y: 20,
			width: 1400,
			height: 800,
			fullscreen: true,
		});
		expect(options).toMatchObject({
			x: 10,
			y: 20,
			width: 1400,
			height: 800,
			fullscreen: true,
			minWidth: 1280,
			minHeight: 720,
			frame: false,
		});
	});
});

describe("#787: Wayland does not grow the window on every launch", () => {
	function opened(bounds = { x: 100, y: 50, width: 1300, height: 760 }) {
		const state = { bounds, maximized: false, fullScreen: false };
		const listeners = new Map<string, Array<() => void>>();
		const window = {
			getBounds: () => state.bounds,
			setBounds: vi.fn(),
			isMaximized: () => state.maximized,
			isFullScreen: () => state.fullScreen,
			once: (name: "resize" | "close", listener: () => void) => {
				listeners.set(name, [...(listeners.get(name) ?? []), listener]);
			},
		};
		keepOpeningBounds(window as never);
		const emit = (name: "resize" | "close") => {
			for (const listener of listeners.get(name)?.splice(0) ?? []) listener();
		};
		const resize = (next: Partial<typeof state>) => {
			Object.assign(state, next);
			emit("resize");
		};
		return { window, resize, state, emit };
	}

	// Measured on Hyprland: Electron adds the frameless window's shadow
	// insets to the bounds when the compositor first configures it.
	test("the first configure that grows the window gives back the bounds it opened with", () => {
		const { window, resize } = opened();
		resize({ bounds: { x: 94, y: 50, width: 1312, height: 782 } });
		expect(window.setBounds).toHaveBeenCalledExactlyOnceWith({
			x: 100,
			y: 50,
			width: 1300,
			height: 760,
		});
	});

	// Electron sends that resize late: a window closed at once never sees it.
	test("closing before that resize also gives back the bounds it opened with", () => {
		const { window, state, emit } = opened();
		state.bounds = { x: 94, y: 50, width: 1312, height: 782 };
		emit("close");
		expect(window.setBounds).toHaveBeenCalledExactlyOnceWith({
			x: 100,
			y: 50,
			width: 1300,
			height: 760,
		});
		emit("resize");
		expect(window.setBounds).toHaveBeenCalledOnce();
	});

	test("a window the compositor tiles, maximizes or shrinks keeps that", () => {
		for (const next of [
			{ bounds: { x: 0, y: 0, width: 1520, height: 792 }, maximized: true },
			{ bounds: { x: 0, y: 0, width: 1920, height: 1080 }, fullScreen: true },
			{ bounds: { x: 0, y: 0, width: 1280, height: 720 } },
		]) {
			const { window, resize } = opened();
			resize(next);
			expect(window.setBounds).not.toHaveBeenCalled();
		}
	});

	test("only the first configure: later resizes are the player's", () => {
		const { window, resize } = opened();
		resize({ bounds: { x: 100, y: 50, width: 1300, height: 760 } });
		resize({ bounds: { x: 100, y: 50, width: 1500, height: 900 } });
		expect(window.setBounds).not.toHaveBeenCalled();
	});
});

describe("plan 32, D1: the minimum window grows with the interface scale", () => {
	test.each([
		[90, 1152, 648],
		[100, 1280, 720],
		[110, 1408, 792],
		[125, 1600, 900],
	] as const)(
		"at %i percent the window is at least %i×%i",
		(scale, width, height) => {
			expect(minimumWindowSize(scale)).toEqual({ width, height });
			expect(createMainWindowOptions(undefined, scale)).toMatchObject({
				minWidth: width,
				minHeight: height,
			});
		},
	);

	test("the page opens at the saved scale, before any paint", () => {
		expect(createMainWindowOptions().webPreferences?.zoomFactor).toBe(1);
		expect(
			createMainWindowOptions(undefined, 125).webPreferences?.zoomFactor,
		).toBe(1.25);
	});

	test("at 125 %, a first window or a small saved one opens at 1600×900", () => {
		expect(windowPlacement(normal, [primary], primary, 125)).toEqual({
			width: 1600,
			height: 900,
			fullscreen: false,
		});
		const bounds = { x: 10, y: 10, width: 1300, height: 740 };
		expect(
			windowPlacement({ ...normal, bounds }, [primary], primary, 125),
		).toEqual({ x: 10, y: 10, width: 1600, height: 900, fullscreen: false });
	});

	test("only the scales whose minimum fits the work area", () => {
		expect(scalesThatFit(primary)).toEqual([90, 100, 110, 125]);
		expect(scalesThatFit({ x: 0, y: 0, width: 1600, height: 860 })).toEqual([
			90, 100, 110,
		]);
		expect(scalesThatFit({ x: 0, y: 0, width: 1366, height: 728 })).toEqual([
			90, 100,
		]);
		expect(scalesThatFit({ x: 0, y: 0, width: 1024, height: 600 })).toEqual([]);
	});

	test("a saved scale that no longer fits falls back to the largest that does", () => {
		const small = { x: 0, y: 0, width: 1366, height: 728 };
		expect(fitScale(125, small)).toBe(100);
		expect(fitScale(90, small)).toBe(90);
		expect(fitScale(125, primary)).toBe(125);
	});

	test("on a screen where no scale fits, the default 100 % is kept unless a smaller scale was saved", () => {
		const tiny = { x: 0, y: 0, width: 1024, height: 720 };
		expect(scalesThatFit(tiny)).toEqual([]);
		expect(fitScale(100, tiny)).toBe(100);
		expect(fitScale(110, tiny)).toBe(100);
		expect(fitScale(125, tiny)).toBe(100);
		expect(fitScale(90, tiny)).toBe(90);
	});
});

function navigation() {
	const contents = {
		on: vi.fn(),
		setWindowOpenHandler: vi.fn(),
	};
	const openExternal = vi.fn().mockResolvedValue(undefined);
	secureNavigation(contents, openExternal);
	const navigate = contents.on.mock.calls.find(
		([name]) => name === "will-navigate",
	)?.[1];
	const open = contents.setWindowOpenHandler.mock.calls[0]?.[0];
	return { navigate, open, openExternal };
}

test("prevents navigation even to the attribution site", () => {
	const { navigate, openExternal } = navigation();
	const preventDefault = vi.fn();
	navigate({ preventDefault, url: "https://lol.fandom.com/" });
	expect(preventDefault).toHaveBeenCalledOnce();
	expect(openExternal).not.toHaveBeenCalled();
});

test("opens the Leaguepedia attribution in the system browser only", () => {
	const { open, openExternal } = navigation();
	const url = "https://lol.fandom.com/wiki/League_of_Legends_Esports_Wiki";
	expect(open({ url })).toEqual({ action: "deny" });
	expect(openExternal).toHaveBeenCalledExactlyOnceWith(url);
});

test.each([
	"https://creativecommons.org/licenses/by-sa/3.0/",
	"https://www.communitydragon.org/",
	"https://lolesports.com/",
	"https://www.npmjs.com/package/react",
])("opens the credits link %s in the system browser", (url) => {
	const { open, openExternal } = navigation();
	expect(open({ url })).toEqual({ action: "deny" });
	expect(openExternal).toHaveBeenCalledExactlyOnceWith(url);
});

test.each([
	"https://other.example/",
	"https://evil.creativecommons.org/",
	"https://lol.fandom.com.example/",
	"https://lol.fandom.com@other.example/",
	"https://user@lol.fandom.com/",
	"https://lol.fandom.com:8443/",
	"http://lol.fandom.com/",
	"file:///tmp/data",
	"blob:https://lol.fandom.com/id",
	"mailto:someone@example.org",
	"about:blank",
	"invalid",
])("denies the popup and leaves the browser closed for %s", (url) => {
	const { open, openExternal } = navigation();
	expect(open({ url })).toEqual({ action: "deny" });
	expect(openExternal).not.toHaveBeenCalled();
});
