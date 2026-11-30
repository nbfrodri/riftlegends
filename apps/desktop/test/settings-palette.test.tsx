import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
	getPalette,
	initPalette,
	PALETTE_STORAGE_KEY,
	setPalette,
} from "../src/renderer/accessibility/palette";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

beforeEach(() => {
	setPalette("default");
	localStorage.clear();
	window.history.replaceState(null, "", "?content=fictional");
});
afterEach(cleanup);

const marked = () => document.documentElement.dataset.palette;

async function renderAccessibility(locale = "en-US") {
	await renderInLocale(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={createAppRouter("/ajustes?tab=accessibility")} />
		</AssetsProvider>,
		locale,
	);
	await screen.findByRole("heading", { level: 1 });
	return userEvent.setup();
}

describe("plan 32, A3: colour-blind side palette", () => {
	test("is off by default, with nothing stored", () => {
		expect(getPalette({ reload: true })).toBe("default");
		initPalette();
		expect(marked()).toBeUndefined();
	});

	test("reads a stored choice at startup, and ignores junk", () => {
		localStorage.setItem(PALETTE_STORAGE_KEY, "cvd");
		initPalette();
		expect(marked()).toBe("cvd");
		localStorage.setItem(PALETTE_STORAGE_KEY, "sepia");
		initPalette();
		expect(marked()).toBeUndefined();
	});

	test("setting it stores it and marks <html>", () => {
		setPalette("cvd");
		expect(localStorage.getItem(PALETTE_STORAGE_KEY)).toBe("cvd");
		expect(marked()).toBe("cvd");
		setPalette("default");
		expect(localStorage.getItem(PALETTE_STORAGE_KEY)).toBe("default");
		expect(marked()).toBeUndefined();
	});

	test("Settings > Accessibility has the switch, off by default", async () => {
		const user = await renderAccessibility();
		const panel = screen.getByRole("tabpanel");
		const group = within(panel).getByRole("radiogroup", {
			name: "Colour-blind colours",
		});
		expect(
			(within(group).getByRole("radio", { name: "Off" }) as HTMLInputElement)
				.checked,
		).toBe(true);
		await user.click(within(group).getByRole("radio", { name: "On" }));
		expect(marked()).toBe("cvd");
		expect(getPalette({ reload: true })).toBe("cvd");
	});

	test("says the sides keep their names, in Spanish", async () => {
		await renderAccessibility("es-ES");
		const panel = screen.getByRole("tabpanel");
		expect(
			within(panel).getByRole("radiogroup", {
				name: "Colores para daltonismo",
			}),
		).toBeTruthy();
		expect(within(panel).getByText(/naranja/)).toBeTruthy();
		expect(within(panel).getByText(/azul y rojo/)).toBeTruthy();
	});
});
