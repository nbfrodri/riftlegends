import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { connectDisplaySettings } from "../src/renderer/display/display-store";
import { ResetSettings } from "../src/renderer/settings/reset-settings";
import { fakeAssets } from "./fake-assets";
import { fakeSettings } from "./fake-settings";
import { renderInLocale } from "./render-in-locale";

let disconnect = () => {};
beforeEach(() => {
	localStorage.clear();
	localStorage.setItem("riftlegends.language", "es");
	localStorage.setItem("riftlegends.gameCursor", "off");
	localStorage.setItem("riftlegends.sound", '{"master":10}');
	localStorage.setItem("riftlegends.draft.aiPanel.open", "false");
	localStorage.setItem("someone.else", "kept");
});

test("the step of a series left halfway is not a setting: it stays", async () => {
	localStorage.setItem("riftlegends.series.mark", "{}");
	const { keysWhenMainResets, section, user } = await renderReset();
	await user.click(
		within(section).getByRole("button", { name: "Reset settings" }),
	);
	await user.click(await screen.findByRole("button", { name: "Reset" }));
	await waitFor(() =>
		expect(keysWhenMainResets()).toEqual(["riftlegends.series.mark"]),
	);
});
afterEach(() => {
	cleanup();
	disconnect();
});

async function renderReset(locale = "en-US") {
	const main = fakeSettings({ scale: 125, fullScreen: true });
	disconnect = connectDisplaySettings(main.api);
	const assets = fakeAssets({ state: "ready", version: "16.23" });
	// Main reloads the page once it is back to its defaults.
	let keysWhenMainResets: string[] | undefined;
	main.api.reset.mockImplementation(async () => {
		keysWhenMainResets = ourKeys();
	});
	await renderInLocale(
		<AssetsProvider api={assets.api}>
			<ResetSettings />
		</AssetsProvider>,
		locale,
	);
	const section = await screen.findByRole("region", {
		name: /default settings|ajustes por defecto/i,
	});
	return {
		main,
		assets,
		section,
		keysWhenMainResets: () => keysWhenMainResets,
		user: userEvent.setup(),
	};
}

const ourKeys = () =>
	Object.keys(localStorage).filter((key) => key.startsWith("riftlegends."));

describe("plan 32, C4: «Reset settings» asks first", () => {
	test("cancel changes nothing", async () => {
		const { main, section, user } = await renderReset();
		await user.click(
			within(section).getByRole("button", { name: "Reset settings" }),
		);
		const dialog = await screen.findByRole("alertdialog", {
			name: "Reset the settings?",
		});
		expect(dialog.textContent).toMatch(/system/i);
		expect(dialog.textContent).toMatch(/cache/i);
		await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
		await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
		expect(ourKeys()).toHaveLength(4);
		expect(main.api.reset).not.toHaveBeenCalled();
	});

	test("confirming clears every riftlegends.* key, then main resets and reloads; the cache stays", async () => {
		const { main, assets, keysWhenMainResets, section, user } =
			await renderReset();
		await user.click(
			within(section).getByRole("button", { name: "Reset settings" }),
		);
		await user.click(await screen.findByRole("button", { name: "Reset" }));
		await waitFor(() => expect(main.api.reset).toHaveBeenCalledOnce());
		// Cleared before main reloads: the next load follows the system locale.
		expect(keysWhenMainResets()).toEqual([]);
		expect(localStorage.getItem("someone.else")).toBe("kept");
		expect(assets.api.clear).not.toHaveBeenCalled();
		expect(assets.api.sync).not.toHaveBeenCalled();
	});

	test("if main fails, the page settings are still reset and nothing breaks", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		const { main, section, user } = await renderReset();
		main.api.reset.mockRejectedValueOnce(new Error("ipc"));
		await user.click(
			within(section).getByRole("button", { name: "Reset settings" }),
		);
		await user.click(await screen.findByRole("button", { name: "Reset" }));
		await waitFor(() => expect(error).toHaveBeenCalled());
		expect(ourKeys()).toEqual([]);
		error.mockRestore();
	});

	test("speaks Spanish", async () => {
		const { section, user } = await renderReset("es-ES");
		await user.click(
			within(section).getByRole("button", { name: "Restablecer ajustes" }),
		);
		const dialog = await screen.findByRole("alertdialog", {
			name: "¿Restablecer los ajustes?",
		});
		expect(
			within(dialog).getByRole("button", { name: "Restablecer" }),
		).toBeTruthy();
	});
});
