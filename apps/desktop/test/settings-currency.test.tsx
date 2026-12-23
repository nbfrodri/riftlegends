import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import {
	CURRENCY_STORAGE_KEY,
	currency,
	defaultCurrency,
} from "../src/renderer/settings/currency";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

// Plan 32, G7 (#1970): the currency money is shown in, in Settings > General.

beforeEach(() => {
	currency.set(defaultCurrency);
	localStorage.clear();
	window.history.replaceState(null, "", "?content=fictional");
});
afterEach(cleanup);

async function renderGeneral(locale = "en-US") {
	await renderInLocale(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={createAppRouter("/ajustes")} />
		</AssetsProvider>,
		locale,
	);
	await screen.findByRole("heading", { level: 1 });
	return userEvent.setup();
}

const options = (group: string) =>
	within(screen.getByRole("radiogroup", { name: group }))
		.getAllByRole<HTMLInputElement>("radio")
		.map((radio) => [radio.closest("label")?.textContent, radio.checked]);

describe("currency setting (#1970)", () => {
	test("offers dollars, the default, and euros", async () => {
		await renderGeneral();
		expect(screen.getByRole("heading", { name: "Currency" })).toBeTruthy();
		expect(options("Currency")).toEqual([
			["Dollars ($)", true],
			["Euros (€)", false],
		]);
	});

	test("a change applies at once, is stored and read back", async () => {
		const user = await renderGeneral();
		await user.click(screen.getByRole("radio", { name: "Euros (€)" }));
		expect(options("Currency")).toEqual([
			["Dollars ($)", false],
			["Euros (€)", true],
		]);
		expect(localStorage.getItem(CURRENCY_STORAGE_KEY)).toBe("eur");
		expect(currency.get({ reload: true })).toBe("eur");
	});

	test.each(["gbp", "EUR", "[]", "true"])(
		"a stored value that is not valid (%s) falls back to dollars",
		(raw) => {
			localStorage.setItem(CURRENCY_STORAGE_KEY, raw);
			expect(currency.get({ reload: true })).toBe("usd");
		},
	);

	test("says its fixed rate in the language of the app", async () => {
		await renderGeneral();
		expect(screen.getByText(/ €1 = \$1\.13\.$/)).toBeTruthy();
		cleanup();
		await renderGeneral("es-ES");
		expect(options("Moneda")).toEqual([
			["Dólares ($)", true],
			["Euros (€)", false],
		]);
		expect(screen.getByText(/ 1\s€ = 1,13\s\$\.$/)).toBeTruthy();
	});
});
