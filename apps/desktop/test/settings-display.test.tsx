import { RouterProvider } from "@tanstack/react-router";
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import {
	connectDisplaySettings,
	getFullScreen,
} from "../src/renderer/display/full-screen";
import { createAppRouter } from "../src/renderer/router";
import { fakeAssets } from "./fake-assets";
import { fakeSettings } from "./fake-settings";
import { renderInLocale } from "./render-in-locale";

let disconnect = () => {};
beforeEach(() => {
	localStorage.clear();
	window.history.replaceState(null, "", "?content=fictional");
});
afterEach(() => {
	cleanup();
	disconnect();
});

async function renderDisplay(locale = "en-US") {
	await renderInLocale(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={createAppRouter("/ajustes?tab=display")} />
		</AssetsProvider>,
		locale,
	);
	await screen.findByRole("heading", { level: 1 });
	return userEvent.setup();
}

const checked = (name: string) =>
	(screen.getByRole("radio", { name }) as HTMLInputElement).checked;

describe("plan 32, D2: window or full screen", () => {
	test("the Display tab opens in window mode by default", async () => {
		const main = fakeSettings();
		disconnect = connectDisplaySettings(main.api);
		await renderDisplay();
		expect(
			screen
				.getByRole("tab", { name: "Display" })
				.getAttribute("aria-selected"),
		).toBe("true");
		expect(
			screen.getByRole("radiogroup", { name: "Display mode" }),
		).toBeTruthy();
		expect(checked("Window")).toBe(true);
		expect(checked("Full screen")).toBe(false);
		expect(screen.getByText(/F11/)).toBeTruthy();
	});

	test("choosing Full screen asks main, and main's answer checks it", async () => {
		const main = fakeSettings();
		disconnect = connectDisplaySettings(main.api);
		const user = await renderDisplay();
		await user.click(screen.getByRole("radio", { name: "Full screen" }));
		expect(main.api.set).toHaveBeenCalledExactlyOnceWith({ fullScreen: true });
		await waitFor(() => expect(checked("Full screen")).toBe(true));
		await user.click(screen.getByRole("radio", { name: "Window" }));
		expect(main.api.set).toHaveBeenLastCalledWith({ fullScreen: false });
		await waitFor(() => expect(checked("Window")).toBe(true));
	});

	test("F11 in main updates the choice", async () => {
		const main = fakeSettings();
		disconnect = connectDisplaySettings(main.api);
		await renderDisplay();
		act(() => main.emit({ fullScreen: true }));
		expect(checked("Full screen")).toBe(true);
	});

	test("starts from main's state when the app opens in full screen", async () => {
		const main = fakeSettings({ fullScreen: true });
		disconnect = connectDisplaySettings(main.api);
		await waitFor(() => expect(getFullScreen()).toBe(true));
		await renderDisplay();
		expect(checked("Full screen")).toBe(true);
	});

	test("an answer to get that arrives after a change does not undo it", async () => {
		const main = fakeSettings();
		let answer: (value: { fullScreen: boolean }) => void = () => {};
		main.api.get.mockReturnValueOnce(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		disconnect = connectDisplaySettings(main.api);
		main.emit({ fullScreen: true });
		answer({ fullScreen: false });
		await Promise.resolve();
		expect(getFullScreen()).toBe(true);
	});

	test("Spanish texts", async () => {
		disconnect = connectDisplaySettings(fakeSettings().api);
		await renderDisplay("es-ES");
		expect(screen.getByRole("tab", { name: "Pantalla" })).toBeTruthy();
		expect(
			screen.getByRole("radiogroup", { name: "Modo de pantalla" }),
		).toBeTruthy();
		expect(checked("Ventana")).toBe(true);
		expect(
			screen.getByRole("radio", { name: "Pantalla completa" }),
		).toBeTruthy();
	});
});
