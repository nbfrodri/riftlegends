import type { AssetStatus } from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { CacheSettings } from "../src/renderer/assets/cache-settings";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

async function renderCache(
	status: AssetStatus,
	size: number | null,
	locale = "en-US",
) {
	const bridge = fakeAssets(status);
	bridge.api.size.mockResolvedValue(size);
	await renderInLocale(
		<AssetsProvider api={bridge.api}>
			<CacheSettings />
		</AssetsProvider>,
		locale,
	);
	const section = await screen.findByRole("region", { name: /cache|caché/i });
	return { bridge, section, user: userEvent.setup() };
}

const ready = { state: "ready", version: "16.23" } as const;

describe("C2: how much the cache takes", () => {
	test("in MB, with one decimal at most", async () => {
		const { section } = await renderCache(ready, 157_340_000);
		expect(await within(section).findByText(/157\.3 MB/)).toBeTruthy();
	});

	test("an empty cache takes 0 MB", async () => {
		const { section } = await renderCache({ state: "missing" }, 0);
		expect(await within(section).findByText(/^Takes 0 MB/)).toBeTruthy();
	});

	test("an unreadable folder says it could not be measured", async () => {
		const { section } = await renderCache(ready, null);
		expect(
			await within(section).findByText("Could not be measured"),
		).toBeTruthy();
	});

	test("a failed IPC call also says it could not be measured", async () => {
		const bridge = fakeAssets(ready);
		bridge.api.size.mockRejectedValue(new Error("ipc"));
		await renderInLocale(
			<AssetsProvider api={bridge.api}>
				<CacheSettings />
			</AssetsProvider>,
			"en-US",
		);
		expect(await screen.findByText("Could not be measured")).toBeTruthy();
	});

	test("speaks Spanish", async () => {
		const { section } = await renderCache(ready, 2_500_000, "es-ES");
		expect(await within(section).findByText(/2,5 MB/)).toBeTruthy();
		expect(
			within(section).getByRole("button", { name: "Vaciar caché" }),
		).toBeTruthy();
	});

	test("measures again when a download ends", async () => {
		const { bridge, section } = await renderCache(
			{ state: "syncing", progress: { completed: 1, total: 4 } },
			1_000_000,
		);
		expect(await within(section).findByText(/1 MB/)).toBeTruthy();
		bridge.api.size.mockResolvedValue(9_000_000);
		// The status poll sees the download end.
		bridge.api.status.mockResolvedValue(ready);
		expect(
			await within(section).findByText(/9 MB/, {}, { timeout: 3000 }),
		).toBeTruthy();
	});
});

describe("C3: «Clear cache» asks first", () => {
	test("disabled while downloading", async () => {
		const { section } = await renderCache(
			{ state: "syncing", progress: { completed: 1, total: 4 } },
			1_000_000,
		);
		expect(
			within(section)
				.getByRole("button", { name: "Clear cache" })
				.hasAttribute("disabled"),
		).toBe(true);
	});

	test("cancel deletes nothing", async () => {
		const { bridge, section, user } = await renderCache(ready, 1_000_000);
		await user.click(
			await within(section).findByRole("button", { name: "Clear cache" }),
		);
		const dialog = await screen.findByRole("alertdialog", {
			name: "Clear the cache?",
		});
		expect(dialog.textContent).toMatch(/download/i);
		await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
		await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
		expect(bridge.api.clear).not.toHaveBeenCalled();
		expect(bridge.api.sync).not.toHaveBeenCalled();
	});

	test("confirming clears the cache and starts the download again", async () => {
		const { bridge, section, user } = await renderCache(ready, 1_000_000);
		await user.click(
			await within(section).findByRole("button", { name: "Clear cache" }),
		);
		await user.click(await screen.findByRole("button", { name: "Clear" }));
		expect(bridge.api.clear).toHaveBeenCalledOnce();
		await waitFor(() => expect(bridge.api.sync).toHaveBeenCalledOnce());
		expect(bridge.api.clear.mock.invocationCallOrder[0]).toBeLessThan(
			bridge.api.sync.mock.invocationCallOrder[0] ?? 0,
		);
	});
});
