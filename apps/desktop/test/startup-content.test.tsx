import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadRealContent } from "@rift-legends/core";
import { RouterProvider } from "@tanstack/react-router";
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { createAppRouter } from "../src/renderer/router";
import { renderWithDraftCore } from "./draft-core";
import { fakeAssets, testCatalog } from "./fake-assets";

afterEach(cleanup);
const ids = loadRealContent().draft.champions.map((c) => c.id);
const ready = { state: "ready", version: "16.23" } as const;
const open = (assets: ReturnType<typeof fakeAssets>) =>
	renderWithDraftCore(
		<RouterProvider router={createAppRouter()} />,
		"en-US",
		undefined,
		undefined,
		{ assets: assets.api, content: "real" },
	);

test("shows download progress before mounting navigation or draft", async () => {
	await open(
		fakeAssets({ state: "syncing", progress: { completed: 3, total: 8 } }),
	);
	expect(
		(await screen.findByRole("progressbar")).getAttribute("aria-valuenow"),
	).toBe("3");
	expect(screen.queryByRole("navigation")).toBeNull();
	expect(screen.queryByRole("button", { name: "Start series" })).toBeNull();
});

test.each(["error", "missing"] as const)(
	"recovers from %s after retry with a complete cache",
	async (state) => {
		const assets = fakeAssets({ state }, testCatalog(ids));
		await open(assets);
		expect(await screen.findByText(/connect once/i)).toBeTruthy();
		await userEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(assets.api.sync).toHaveBeenCalledOnce();
		expect(screen.getByRole("progressbar")).toBeTruthy();
		await act(async () => assets.finish(ready));
		expect(
			await screen.findByRole(
				"navigation",
				{ name: "Main menu" },
				{ timeout: 8000 },
			),
		).toBeTruthy();
	},
);
test.each([
	["disk-full", /the disk is full/i],
	["read-only", /folder cannot be written/i],
] as const)(
	"a %s disk while downloading the catalog says so, not a connection problem (#1364)",
	async (disk, words) => {
		await open(fakeAssets({ state: "error", disk }));
		expect(await screen.findByText(words)).toBeTruthy();
		expect(screen.queryByText(/connect once/i)).toBeNull();
		expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
	},
);
test("rejects a verified catalog missing a real champion", async () => {
	await open(fakeAssets(ready, testCatalog(ids.slice(1))));
	expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy();
	expect(screen.queryByRole("navigation")).toBeNull();
});

test("opens from the complete installed catalog during the background update check", async () => {
	await open(
		fakeAssets(
			{
				state: "syncing",
				progress: { completed: 0, total: 0, cachedVersion: "16.23" },
			},
			testCatalog(ids),
		),
	);
	expect(
		await screen.findByRole(
			"navigation",
			{ name: "Main menu" },
			{ timeout: 5000 },
		),
	).toBeTruthy();
});

test("#555: holds the loading screen while the cache is incomplete, then opens", async () => {
	const assets = fakeAssets(
		{
			state: "syncing",
			progress: { completed: 2, total: 5, incomplete: true },
		},
		testCatalog(ids),
	);
	await open(assets);
	expect(
		(await screen.findByRole("progressbar")).getAttribute("aria-valuenow"),
	).toBe("2");
	expect(screen.getByText("Downloading…")).toBeTruthy();
	expect(screen.queryByRole("navigation")).toBeNull();
	await act(async () => assets.finish(ready));
	expect(
		await screen.findByRole(
			"navigation",
			{ name: "Main menu" },
			{ timeout: 8000 },
		),
	).toBeTruthy();
});

test("#555: offline with an incomplete cache shows a notice and lets the player continue", async () => {
	await open(
		fakeAssets(
			{ state: "ready", version: "16.23", incomplete: true },
			testCatalog(ids),
		),
	);
	expect(await screen.findByText(/official images and sounds/i)).toBeTruthy();
	expect(screen.queryByRole("navigation")).toBeNull();
	await userEvent.click(screen.getByRole("button", { name: "Continue" }));
	expect(
		await screen.findByRole(
			"navigation",
			{ name: "Main menu" },
			{ timeout: 8000 },
		),
	).toBeTruthy();
});

// #570: main sends progress events and answers status polls on different
// pipes, so a progress event sent just before "ready" can arrive after it.
test("#570: a late progress event after the offline notice does not open the app", async () => {
	const assets = fakeAssets(
		{ state: "ready", version: "16.23", incomplete: true },
		testCatalog(ids),
	);
	await open(assets);
	expect(await screen.findByText(/official images and sounds/i)).toBeTruthy();
	await act(async () =>
		assets.progress({ completed: 0, total: 5, incomplete: true }),
	);
	expect(screen.queryByRole("navigation")).toBeNull();
	// The status poll then answers what main really has: ready, offline.
	assets.api.status.mockResolvedValue({
		state: "ready",
		version: "16.23",
		incomplete: true,
	});
	expect(
		await screen.findByRole("button", { name: "Continue" }, { timeout: 4000 }),
	).toBeTruthy();
	expect(screen.queryByRole("navigation")).toBeNull();
});

// Plan 32, C3: «Vaciar caché» takes the app back to the loading screen.
async function clearFromSettings(assets: ReturnType<typeof fakeAssets>) {
	await renderWithDraftCore(
		<RouterProvider router={createAppRouter("/ajustes?tab=data")} />,
		"en-US",
		undefined,
		undefined,
		{ assets: assets.api, content: "real" },
	);
	await userEvent.click(
		await screen.findByRole(
			"button",
			{ name: "Clear cache" },
			{ timeout: 5000 },
		),
	);
	await userEvent.click(await screen.findByRole("button", { name: "Clear" }));
	expect(assets.api.clear).toHaveBeenCalledOnce();
}

test("C3: clearing the cache shows the loading screen, which downloads it again", async () => {
	const assets = fakeAssets(ready, testCatalog(ids));
	await clearFromSettings(assets);
	await waitFor(() => expect(assets.api.sync).toHaveBeenCalledOnce());
	expect(screen.queryByRole("navigation")).toBeNull();
	expect(screen.getByRole("progressbar")).toBeTruthy();
	await act(async () => assets.finish(ready));
	expect(
		await screen.findByRole("tab", { name: "Data" }, { timeout: 8000 }),
	).toBeTruthy();
});

test("C3: cleared without network, the kept catalog lets the player continue with the fallback art", async () => {
	const assets = fakeAssets(ready, testCatalog(ids));
	await clearFromSettings(assets);
	await waitFor(() => expect(assets.api.sync).toHaveBeenCalledOnce());
	await act(async () => assets.finish({ ...ready, incomplete: true }));
	await userEvent.click(
		await screen.findByRole("button", { name: "Continue" }, { timeout: 4000 }),
	);
	expect(
		await screen.findByRole("tab", { name: "Data" }, { timeout: 8000 }),
	).toBeTruthy();
});

// The loading screen shows only the Pulso pieces, without the icon's dark tile,
// so the logo sits on the panel's own colour. The HTML copy uses the same one.
test("the loading screen shows the tile-less Pulso mark at 48 px, like its HTML copy", async () => {
	const { container } = await open(
		fakeAssets({ state: "syncing", progress: { completed: 0, total: 0 } }),
	);
	await screen.findByRole("progressbar");
	const icon = container.querySelector('main img[height="48"]');
	expect(icon?.getAttribute("src")).toBe("./mark.svg");
	const html = readFileSync(
		join(dirname(fileURLToPath(import.meta.url)), "../src/renderer/index.html"),
		"utf8",
	);
	expect(html).toMatch(
		/<img src="\.\/mark\.svg" alt="" width="54" height="48" \/>/,
	);
});

// #933: index.html paints its own loading screen before React mounts. It stays
// under this one, so the window never shows an empty frame, and goes when the
// app opens.
const htmlSplash = () => {
	const splash = document.createElement("div");
	splash.id = "startup-splash";
	document.body.prepend(splash);
	return splash;
};

test("#933: the HTML loading screen stays until the app opens", async () => {
	const splash = htmlSplash();
	const assets = fakeAssets(
		{ state: "syncing", progress: { completed: 0, total: 0 } },
		testCatalog(ids),
	);
	await open(assets);
	await screen.findByRole("progressbar");
	expect(splash.isConnected).toBe(true);
	await act(async () => assets.finish(ready));
	await screen.findByRole(
		"navigation",
		{ name: "Main menu" },
		{ timeout: 8000 },
	);
	expect(splash.isConnected).toBe(false);
});

test("#933: with the fictional set the app opens at once, without the HTML loading screen", async () => {
	const splash = htmlSplash();
	await renderWithDraftCore(<RouterProvider router={createAppRouter()} />);
	await screen.findByRole("navigation", { name: "Main menu" });
	expect(splash.isConnected).toBe(false);
});
