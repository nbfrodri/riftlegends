import { type DisplaySettings, UI_SCALES } from "@rift-legends/contracts";
import { TooltipProvider } from "@rift-legends/ui-kit/components/tooltip";
import { RouterProvider } from "@tanstack/react-router";
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import {
	connectDisplaySettings,
	getFullScreen,
} from "../src/renderer/display/display-store";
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
		<TooltipProvider delay={0}>
			<AssetsProvider api={fakeAssets().api}>
				<RouterProvider router={createAppRouter("/ajustes?tab=display")} />
			</AssetsProvider>
		</TooltipProvider>,
		locale,
	);
	await screen.findByRole("heading", { level: 1 });
	return userEvent.setup();
}

const radio = (name: string | RegExp) =>
	screen.getByRole("radio", { name }) as HTMLInputElement;
const checked = (name: string | RegExp) => radio(name).checked;
const description = (element: HTMLElement) =>
	document.getElementById(element.getAttribute("aria-describedby") ?? "")
		?.textContent;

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
		let answer: (value: DisplaySettings) => void = () => {};
		main.api.get.mockReturnValueOnce(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		disconnect = connectDisplaySettings(main.api);
		main.emit({ fullScreen: true });
		answer({ fullScreen: false, scale: 100, availableScales: UI_SCALES });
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

describe("plan 32, D1: interface scale", () => {
	test("100 % by default, with 90, 110 and 125 % to choose", async () => {
		disconnect = connectDisplaySettings(fakeSettings().api);
		await renderDisplay();
		const group = screen.getByRole("radiogroup", { name: "Interface scale" });
		expect(
			[...group.querySelectorAll("input")].map((input) => input.value),
		).toEqual(["90", "100", "110", "125"]);
		expect(checked(/^100%/)).toBe(true);
		for (const scale of [/^90%/, /^110%/, /^125%/])
			expect(radio(scale).disabled).toBe(false);
	});

	test("choosing a scale asks main, and main's answer checks it", async () => {
		const main = fakeSettings();
		disconnect = connectDisplaySettings(main.api);
		const user = await renderDisplay();
		await user.click(screen.getByText("110%"));
		expect(main.api.set).toHaveBeenCalledExactlyOnceWith({ scale: 110 });
		await waitFor(() => expect(checked(/^110%/)).toBe(true));
	});

	test("starts from the scale main saved", async () => {
		const main = fakeSettings({ scale: 125 });
		disconnect = connectDisplaySettings(main.api);
		await renderDisplay();
		await waitFor(() => expect(checked(/^125%/)).toBe(true));
	});

	test("the scales that do not fit the screen are disabled and say why", async () => {
		const main = fakeSettings({ availableScales: [90, 100] });
		disconnect = connectDisplaySettings(main.api);
		const user = await renderDisplay();
		await waitFor(() => expect(radio(/^125%/).disabled).toBe(true));
		expect(radio(/^110%/).disabled).toBe(true);
		expect(radio(/^90%/).disabled).toBe(false);
		await user.hover(screen.getByText("125%"));
		expect((await screen.findByRole("tooltip")).textContent).toBe(
			"Does not fit this screen: at 125% the window needs at least 1600×900.",
		);
		expect(description(radio("125%"))).toBe(
			"Does not fit this screen: at 125% the window needs at least 1600×900.",
		);
		expect(radio("100%").hasAttribute("aria-describedby")).toBe(false);
	});

	test("opening the tab asks main again, in case the window moved to another screen", async () => {
		const main = fakeSettings();
		disconnect = connectDisplaySettings(main.api);
		await waitFor(() => expect(main.api.get).toHaveBeenCalledOnce());
		main.change({ availableScales: [90, 100, 110] });
		await renderDisplay();
		await waitFor(() => expect(radio(/^125%/).disabled).toBe(true));
	});

	test("Spanish texts", async () => {
		disconnect = connectDisplaySettings(
			fakeSettings({ availableScales: [90, 100] }).api,
		);
		await renderDisplay("es-ES");
		expect(
			screen.getByRole("radiogroup", { name: "Escala de la interfaz" }),
		).toBeTruthy();
		expect(checked(/^100\u00a0%/)).toBe(true);
		await waitFor(() => expect(radio(/^125\u00a0%/).disabled).toBe(true));
		expect(description(radio("110\u00a0%"))).toBe(
			"No cabe en esta pantalla: al 110\u00a0% la ventana necesita al menos 1408×792.",
		);
	});
});
