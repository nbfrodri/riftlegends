import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { pingChannel } from "../src/shared/bridge";

const session = {
	setPermissionCheckHandler: vi.fn(),
	setPermissionRequestHandler: vi.fn(),
	protocol: { handle: vi.fn() },
};
const mainFrame = {};
const display = { x: 0, y: 0, width: 1920, height: 1040 };
const loadRenderer = vi.fn();
const assetSync = vi.fn(() => new Promise<never>(() => {}));
const acquireInstance = vi.fn(() => true);
const quit = vi.fn();
const handlers = new Map<
	string,
	(event: { senderFrame: unknown }) => unknown
>();

const forkCore = vi.fn(() => ({
	on: vi.fn(),
	postMessage: vi.fn(),
	kill: vi.fn(),
}));

beforeEach(async () => {
	vi.resetModules();
	vi.clearAllMocks();
	handlers.clear();
	vi.doMock("electron", () => ({
		app: {
			requestSingleInstanceLock: acquireInstance,
			releaseSingleInstanceLock: vi.fn(),
			quit,
			whenReady: () => Promise.resolve(),
			on: vi.fn(),
			once: vi.fn(),
			getLocale: () => "en-US",
			getPath: () => "/profile",
			getVersion: () => "1.2.3",
		},
		utilityProcess: { fork: forkCore },
		// Main's export and import dialogs (#810); startup opens none.
		dialog: {},
		BrowserWindow: class {
			webContents = {
				session,
				mainFrame,
				on: vi.fn(),
				setWindowOpenHandler: vi.fn(),
			};
			on = vi.fn();
			once = vi.fn();
			isVisible = () => false;
			isDestroyed = () => false;
			show = vi.fn();
			getBounds = () => display;
			loadFile = loadRenderer;
			loadURL = loadRenderer;
		},
		ipcMain: { handle: handlers.set.bind(handlers) },
		screen: {
			getAllDisplays: () => [{ workArea: display }],
			getPrimaryDisplay: () => ({ workArea: display }),
		},
		shell: { openExternal: vi.fn() },
		protocol: { registerSchemesAsPrivileged: vi.fn() },
	}));
	// electron-vite turns this import into a path; Vitest would run the module.
	vi.doMock("../src/core-host/index?modulePath", () => ({
		default: "core.js",
	}));
	vi.doMock("../src/main/assets/minimap-worker?modulePath", () => ({
		default: "minimap-worker.js",
	}));
	vi.doMock("../src/main/assets/cache", () => ({
		createAssetCache: () => ({
			sync: assetSync,
			getStatus: vi.fn(),
			subscribe: () => vi.fn(),
			subscribeTeamLogos: () => vi.fn(),
			subscribePlayerPhotos: () => vi.fn(),
		}),
	}));
	await import("../src/main/index");
});

test("D0 loads the renderer while asset synchronization is pending", () => {
	expect(assetSync).toHaveBeenCalledOnce();
	expect(assetSync).toHaveBeenCalledBefore(loadRenderer);
});

test("forks the core with the careers folder and the app version (#729)", () => {
	expect(forkCore).toHaveBeenCalledWith(
		"core.js",
		[`--careers=${join("/profile", "careers")}`, "--game-version=1.2.3"],
		expect.anything(),
	);
});

// An exiting instance releases the lock when it starts quitting, so the
// game reopens at once (#241); one that is still open keeps it (plan 28, L5).
test("L5: a second instance quits before opening a window or the core", async () => {
	vi.resetModules();
	vi.clearAllMocks();
	acquireInstance.mockReturnValueOnce(false);
	await import("../src/main/index");
	await Promise.resolve();
	expect(quit).toHaveBeenCalledOnce();
	expect(assetSync).not.toHaveBeenCalled();
	expect(loadRenderer).not.toHaveBeenCalled();
	expect(forkCore).not.toHaveBeenCalled();
});

test.each(["notifications", "media"])(
	"denies %s checks before loading the renderer",
	(permission) => {
		expect(session.setPermissionCheckHandler).toHaveBeenCalledBefore(
			loadRenderer,
		);
		const check = session.setPermissionCheckHandler.mock.calls[0]?.[0];
		expect(check(null, permission, "file://", {})).toBe(false);
	},
);

test.each(["notifications", "media"])(
	"denies %s requests before loading the renderer",
	(permission) => {
		expect(session.setPermissionRequestHandler).toHaveBeenCalledBefore(
			loadRenderer,
		);
		const request = session.setPermissionRequestHandler.mock.calls[0]?.[0];
		const reply = vi.fn();
		request(null, permission, reply, {});
		expect(reply).toHaveBeenCalledExactlyOnceWith(false);
	},
);

test.each([{}, null])(
	"rejects ping from a foreign or destroyed frame",
	(senderFrame) => {
		const ping = handlers.get(pingChannel);
		expect(ping?.({ senderFrame: mainFrame })).toBe("pong");
		expect(() => ping?.({ senderFrame })).toThrow(/main frame/);
	},
);
