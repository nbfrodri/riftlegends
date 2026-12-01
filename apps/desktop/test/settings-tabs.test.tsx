import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createAppRouter } from "../src/renderer/router";
import { renderWithDraftCore } from "./draft-core";
import { fakeAssets } from "./fake-assets";

beforeEach(() => {
	localStorage.clear();
	window.history.replaceState(null, "", "?content=fictional");
});
afterEach(cleanup);

async function renderAt(path: string, locale = "en-US") {
	const router = createAppRouter(path);
	// With the core, because P2 visits the Market, which reads the content (#719).
	await renderWithDraftCore(
		<RouterProvider router={router} />,
		locale,
		undefined,
		undefined,
		{ assets: fakeAssets().api },
	);
	await screen.findByRole("heading", { level: 1, name: /Settings|Ajustes/ });
	return { router, user: userEvent.setup() };
}

const selectedTab = () =>
	screen
		.getAllByRole("tab")
		.find((tab) => tab.getAttribute("aria-selected") === "true")?.textContent;

const EN = [
	"General",
	"Display",
	"Sound",
	"Match",
	"Accessibility",
	"Data",
	"Shortcuts",
	"Credits",
];
const ES = [
	"General",
	"Pantalla",
	"Sonido",
	"Partida",
	"Accesibilidad",
	"Datos",
	"Atajos",
	"Créditos",
];

describe("plan 32, E1: Settings as tabs", () => {
	test("shows only the tabs with settings, in order, in English and Spanish", async () => {
		await renderAt("/ajustes");
		const list = screen.getByRole("tablist", { name: "Settings sections" });
		expect(
			within(list)
				.getAllByRole("tab")
				.map((tab) => tab.textContent),
		).toEqual(EN);
		cleanup();
		await renderAt("/ajustes", "es-ES");
		const lista = screen.getByRole("tablist", {
			name: "Secciones de ajustes",
		});
		expect(
			within(lista)
				.getAllByRole("tab")
				.map((tab) => tab.textContent),
		).toEqual(ES);
	});

	test("P1: /ajustes opens General; ?tab=sound opens Sound", async () => {
		await renderAt("/ajustes");
		expect(selectedTab()).toBe("General");
		cleanup();
		await renderAt("/ajustes?tab=sound");
		expect(selectedTab()).toBe("Sound");
		expect(
			within(screen.getByRole("tabpanel")).getByRole("slider", {
				name: "Master volume",
			}),
		).toBeTruthy();
	});

	test.each(["/ajustes?tab=klingon", "/ajustes?tab="])(
		"P1: %s falls back to General without an error",
		async (path) => {
			await renderAt(path);
			expect(selectedTab()).toBe("General");
		},
	);

	test("P2: changing tab replaces the search, and Back restores the tab", async () => {
		const { router, user } = await renderAt("/ajustes");
		const length = router.history.length;
		await user.click(screen.getByRole("tab", { name: "Data" }));
		await waitFor(() =>
			expect(router.state.location.search).toEqual({ tab: "data" }),
		);
		await user.click(screen.getByRole("tab", { name: "Sound" }));
		await waitFor(() =>
			expect(router.state.location.search).toEqual({ tab: "sound" }),
		);
		expect(router.history.length).toBe(length);

		for (let round = 0; round < 2; round++) {
			await router.navigate({ to: "/sandbox/mercado" });
			await screen.findByRole("heading", { level: 1, name: "Market" });
			router.history.back();
			await screen.findByRole("heading", { level: 1, name: "Settings" });
			await waitFor(() => expect(selectedTab()).toBe("Sound"));
		}
		expect(router.history.length).toBe(length + 1);
	});

	test("P3: /ajustes/creditos lands on the Credits tab", async () => {
		const { router } = await renderAt("/ajustes/creditos");
		await waitFor(() => expect(selectedTab()).toBe("Credits"));
		expect(router.state.location.pathname).toBe("/ajustes");
		expect(router.state.location.search).toEqual({ tab: "credits" });
		expect(
			within(screen.getByRole("tabpanel")).getByRole("region", {
				name: "Data sources",
			}),
		).toBeTruthy();
	});

	test("each current setting lives in its tab (G1, G2, S1, C1, R1)", async () => {
		const { user } = await renderAt("/ajustes");
		const panel = () => screen.getByRole("tabpanel");
		expect(
			within(panel()).getByRole("combobox", { name: "Language" }),
		).toBeTruthy();
		expect(
			within(panel()).getByRole("radiogroup", { name: "Game cursor" }),
		).toBeTruthy();
		await user.click(screen.getByRole("tab", { name: "Sound" }));
		expect(
			within(panel()).getByRole("slider", { name: "Effects volume" }),
		).toBeTruthy();
		await user.click(screen.getByRole("tab", { name: "Data" }));
		expect(
			within(panel()).getByRole("region", { name: "Content" }),
		).toBeTruthy();
		await user.click(screen.getByRole("tab", { name: "Credits" }));
		expect(
			within(panel()).getByRole("region", { name: "Legal notice" }),
		).toBeTruthy();
	});

	test.each(["game"])(
		"the %s tab stays hidden until it has a setting; its link opens General",
		async (tab) => {
			await renderAt(`/ajustes?tab=${tab}`);
			expect(selectedTab()).toBe("General");
			expect(
				within(screen.getByRole("tabpanel")).getByRole("combobox", {
					name: "Language",
				}),
			).toBeTruthy();
		},
	);

	test("P4: arrow keys move between tabs and show their panel", async () => {
		const { user } = await renderAt("/ajustes");
		screen.getByRole("tab", { name: "General" }).focus();
		await user.keyboard("{ArrowRight}");
		expect(document.activeElement?.textContent).toBe("Display");
		await waitFor(() => expect(selectedTab()).toBe("Display"));
		await user.keyboard("{ArrowLeft}{ArrowLeft}");
		expect(document.activeElement?.textContent).toBe("Credits");
		await waitFor(() => expect(selectedTab()).toBe("Credits"));
	});
});
