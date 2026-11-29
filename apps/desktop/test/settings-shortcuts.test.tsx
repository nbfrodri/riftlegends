import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import en from "../../../packages/i18n/locales/en.json" with { type: "json" };
import es from "../../../packages/i18n/locales/es.json" with { type: "json" };
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import { SHORTCUT_GROUPS } from "../src/renderer/settings/shortcuts-panel";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

beforeEach(() => {
	localStorage.clear();
	window.history.replaceState(null, "", "?content=fictional");
});
afterEach(cleanup);

async function renderShortcuts(locale: string) {
	await renderInLocale(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={createAppRouter("/ajustes?tab=shortcuts")} />
		</AssetsProvider>,
		locale,
	);
	await screen.findByRole("heading", { level: 1, name: /Settings|Ajustes/ });
	return screen.getByRole("tabpanel");
}

const keysIn = (panel: HTMLElement) =>
	new Set([...panel.querySelectorAll("kbd")].map((key) => key.textContent));

/** The keys the code handles (shell, draft board, Roles and calendar). */
const KEYS = {
	en: [
		"Alt+B",
		"I",
		"Esc",
		"Right click",
		"Arrows",
		"Home",
		"End",
		"Page Up",
		"Page Down",
		"Enter",
		"Space",
	],
	es: [
		"Alt+B",
		"I",
		"Esc",
		"Clic derecho",
		"Flechas",
		"Inicio",
		"Fin",
		"Re Pág",
		"Av Pág",
		"Intro",
		"Espacio",
	],
};

describe("plan 32, K1: the Shortcuts tab", () => {
	test.each([
		["en-US", "Shortcuts", KEYS.en, ["General", "Draft", "Calendar"]],
		["es-ES", "Atajos", KEYS.es, ["General", "Draft", "Calendario"]],
	])(
		"in %s, lists every shortcut with its key and what it does",
		async (locale, tab, keys, groups) => {
			const panel = await renderShortcuts(locale);
			expect(
				screen.getByRole("tab", { name: tab }).getAttribute("aria-selected"),
			).toBe("true");
			expect(
				within(panel)
					.getAllByRole("heading", { level: 2 })
					.map((heading) => heading.textContent),
			).toEqual(groups);
			const shown = keysIn(panel);
			for (const key of keys) expect(shown, key).toContain(key);
			// Each shortcut is a term (its keys) with its description.
			const terms = panel.querySelectorAll("dt");
			const items = SHORTCUT_GROUPS.flatMap((group) => group.items);
			expect(terms).toHaveLength(items.length);
			for (const term of terms) {
				expect(term.querySelector("kbd")).not.toBeNull();
				expect(term.nextElementSibling?.tagName).toBe("DD");
				expect(term.nextElementSibling?.textContent?.trim()).not.toBe("");
			}
			// Read-only: nothing to press or edit.
			expect(within(panel).queryAllByRole("button")).toHaveLength(0);
			expect(within(panel).queryAllByRole("textbox")).toHaveLength(0);
		},
	);

	test("every group, shortcut and key has text in both catalogs", () => {
		const catalogs = { en, es } as Record<string, Record<string, string>>;
		const keys = new Set<string>();
		for (const group of SHORTCUT_GROUPS) {
			keys.add(`settings.shortcuts.group.${group.id}`);
			for (const item of group.items) {
				keys.add(`settings.shortcuts.${group.id}.${item.id}`);
				for (const key of item.keys) keys.add(`settings.shortcuts.key.${key}`);
			}
		}
		for (const [name, catalog] of Object.entries(catalogs))
			for (const key of keys)
				expect(catalog[key]?.trim(), `${name} ${key}`).toBeTruthy();
	});
});
