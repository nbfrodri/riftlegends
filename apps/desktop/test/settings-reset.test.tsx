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
afterEach(() => {
	cleanup();
	disconnect();
});

async function renderReset(locale = "en-US") {
	const main = fakeSettings({ scale: 125, fullScreen: true });
	disconnect = connectDisplaySettings(main.api);
	const assets = fakeAssets({ state: "ready", version: "16.23" });
	const reload = vi.fn();
	await renderInLocale(
		<AssetsProvider api={assets.api}>
			<ResetSettings reload={reload} />
		</AssetsProvider>,
		locale,
	);
	const section = await screen.findByRole("region", {
		name: /default settings|ajustes por defecto/i,
	});
	return { main, assets, reload, section, user: userEvent.setup() };
}

const ourKeys = () =>
	Object.keys(localStorage).filter((key) => key.startsWith("riftlegends."));

describe("plan 32, C4: «Reset settings» asks first", () => {
	test("cancel changes nothing", async () => {
		const { main, reload, section, user } = await renderReset();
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
		expect(reload).not.toHaveBeenCalled();
	});

	test("confirming clears every riftlegends.* key, resets main and reloads; the cache stays", async () => {
		const { main, assets, reload, section, user } = await renderReset();
		await user.click(
			within(section).getByRole("button", { name: "Reset settings" }),
		);
		await user.click(await screen.findByRole("button", { name: "Reset" }));
		await waitFor(() => expect(reload).toHaveBeenCalledOnce());
		// No stored language: the next load follows the system locale.
		expect(ourKeys()).toEqual([]);
		expect(localStorage.getItem("someone.else")).toBe("kept");
		expect(main.api.reset).toHaveBeenCalledOnce();
		expect(main.api.reset.mock.invocationCallOrder[0]).toBeLessThan(
			reload.mock.invocationCallOrder[0] ?? 0,
		);
		expect(assets.api.clear).not.toHaveBeenCalled();
		expect(assets.api.sync).not.toHaveBeenCalled();
	});

	test("if main fails, the page settings are still reset and the page reloads", async () => {
		const { main, reload, section, user } = await renderReset();
		main.api.reset.mockRejectedValueOnce(new Error("ipc"));
		await user.click(
			within(section).getByRole("button", { name: "Reset settings" }),
		);
		await user.click(await screen.findByRole("button", { name: "Reset" }));
		await waitFor(() => expect(reload).toHaveBeenCalledOnce());
		expect(ourKeys()).toEqual([]);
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
