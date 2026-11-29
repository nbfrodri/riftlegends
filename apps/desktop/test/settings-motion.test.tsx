import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
	getReduceMotion,
	initReduceMotion,
	REDUCE_MOTION_STORAGE_KEY,
	setReduceMotion,
} from "../src/renderer/accessibility/reduce-motion";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

beforeEach(() => {
	setReduceMotion("system");
	localStorage.clear();
	window.history.replaceState(null, "", "?content=fictional");
});
afterEach(cleanup);

const marked = () => document.documentElement.dataset.motion;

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

describe("plan 32, A1: reduce motion", () => {
	test("follows the system by default, with nothing stored", () => {
		expect(getReduceMotion({ reload: true })).toBe("system");
		initReduceMotion();
		expect(marked()).toBeUndefined();
	});

	test("reads a stored choice at startup, and ignores junk", () => {
		localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, "always");
		initReduceMotion();
		expect(marked()).toBe("reduce");
		localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, "sometimes");
		initReduceMotion();
		expect(marked()).toBeUndefined();
	});

	test("setting it stores it and marks <html>", () => {
		setReduceMotion("always");
		expect(localStorage.getItem(REDUCE_MOTION_STORAGE_KEY)).toBe("always");
		expect(marked()).toBe("reduce");
		setReduceMotion("system");
		expect(localStorage.getItem(REDUCE_MOTION_STORAGE_KEY)).toBe("system");
		expect(marked()).toBeUndefined();
	});

	test("Settings > Accessibility has the choice, like the system by default", async () => {
		const user = await renderAccessibility();
		const panel = screen.getByRole("tabpanel");
		const group = within(panel).getByRole("radiogroup", {
			name: "Reduce motion",
		});
		const system = within(group).getByRole("radio", {
			name: "Like the system",
		}) as HTMLInputElement;
		expect(system.checked).toBe(true);
		await user.click(within(group).getByRole("radio", { name: "Always" }));
		expect(marked()).toBe("reduce");
		expect(getReduceMotion({ reload: true })).toBe("always");
		await user.click(system);
		expect(marked()).toBeUndefined();
	});

	test("reads in Spanish", async () => {
		await renderAccessibility("es-ES");
		const group = within(screen.getByRole("tabpanel")).getByRole("radiogroup", {
			name: "Reducir movimiento",
		});
		expect(
			within(group).getByRole("radio", { name: "Como el sistema" }),
		).toBeTruthy();
		expect(within(group).getByRole("radio", { name: "Siempre" })).toBeTruthy();
	});
});
