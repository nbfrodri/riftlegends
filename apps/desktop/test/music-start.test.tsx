import { loadRealContent } from "@rift-legends/core";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SOUND_STORAGE_KEY } from "../src/renderer/sound/settings";
import { fakeAssets, testCatalog } from "./fake-assets";

// #1326: the music waits for the main menu, not the loading screen before it.

const ids = loadRealContent().draft.champions.map((c) => c.id);

/** Every source a media element started playing. */
let started: string[];
let appModules: Awaited<ReturnType<typeof loadApp>>;

function loadApp() {
	return Promise.all([
		import("@tanstack/react-router"),
		import("../src/renderer/router"),
		import("./draft-core"),
	]);
}

beforeEach(async () => {
	started = [];
	// The music player is one per page: each test gets a fresh one.
	vi.resetModules();
	vi.spyOn(document, "hasFocus").mockReturnValue(true);
	vi.stubGlobal(
		"Audio",
		class {
			src = "";
			loop = false;
			volume = 1;
			async play() {
				started.push(this.src);
			}
			pause() {}
			addEventListener() {}
		},
	);
	// Keep the cold router transform out of the first test after the reset.
	appModules = await loadApp();
});

afterEach(async () => {
	const { cleanup } = await import("@testing-library/react");
	cleanup();
	localStorage.clear();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

/** Opens the app on its loading screen; `ready` finishes the download. */
async function openOnLoadingScreen() {
	const [{ RouterProvider }, { createAppRouter }, { renderWithDraftCore }] =
		appModules;
	const assets = fakeAssets({ state: "missing" }, testCatalog(ids));
	await renderWithDraftCore(
		<RouterProvider router={createAppRouter()} />,
		"en-US",
		undefined,
		undefined,
		{ assets: assets.api, content: "real" },
	);
	await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
	expect(screen.getByRole("progressbar")).toBeTruthy();
	return {
		async ready() {
			await act(async () =>
				assets.finish({ state: "ready", version: "16.23" }),
			);
			await screen.findByRole(
				"navigation",
				{ name: "Main menu" },
				{ timeout: 8000 },
			);
		},
	};
}

const stored = (settings: Record<string, unknown>) =>
	localStorage.setItem(
		SOUND_STORAGE_KEY,
		JSON.stringify({
			master: 50,
			effects: 80,
			masterMuted: false,
			effectsMuted: false,
			music: 60,
			musicMuted: false,
			track: "all",
			...settings,
		}),
	);

test("no track plays on the loading screen; the chosen one starts with the main menu", async () => {
	stored({ track: "peaceAtLast" });
	const app = await openOnLoadingScreen();
	expect(started).toEqual([]);
	await app.ready();
	await vi.waitFor(() => expect(started).toHaveLength(1));
	expect(started[0]).toMatch(/peace-at-last\.ogg$/);
});

test.each([
	["the music", { musicMuted: true }],
	["the master volume", { masterMuted: true }],
])("with %s muted, the main menu starts no track", async (_name, muted) => {
	stored(muted);
	const app = await openOnLoadingScreen();
	await app.ready();
	expect(started).toEqual([]);
});
