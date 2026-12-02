import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import { fakeAssets } from "./fake-assets";
import { hostCore, renderWithCore } from "./season-core";

afterEach(cleanup);

async function openMenu(locale = "es-ES", router = createAppRouter()) {
	await renderWithCore(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={router} />
		</AssetsProvider>,
		hostCore(),
		locale,
	);
	return userEvent.setup();
}

const button = (name: string) => screen.getByRole("button", { name });
const sidebar = () =>
	screen.queryByRole("complementary", { name: /Barra lateral|Sidebar/i });

test.each([
	[
		"es-ES",
		"Menú principal",
		"Carrera",
		[
			"Draft rápido",
			"Torneo",
			"Sandbox",
			"Campeones",
			"Base de datos",
			"Ajustes",
		],
		"Nueva",
		"Continuar",
		"Cargar",
		"Próximamente",
	],
	[
		"en-US",
		"Main menu",
		"Career",
		[
			"Quick draft",
			"Tournament",
			"Sandbox",
			"Champions",
			"Database",
			"Settings",
		],
		"New",
		"Continue",
		"Load",
		"Coming soon",
	],
] as const)(
	"M1: startup actions with no saved careers in %s",
	async (locale, title, career, actions, start, resume, load, soon) => {
		await openMenu(locale);
		const menu = await screen.findByRole("navigation", { name: title });
		// With no careers saved, the tile only starts a new one (plan 28, N1).
		const tile = within(menu).getByRole("region", { name: career });
		expect(within(tile).getAllByRole("button")).toEqual([button(start)]);
		expect(within(tile).queryByText(soon)).toBeNull();
		expect(within(menu).getAllByRole("button")).toEqual(
			[start, ...actions].map(button),
		);
		expect(within(menu).queryByText(resume)).toBeNull();
		expect(within(menu).queryByText(load)).toBeNull();
		expect(sidebar()).toBeNull();
	},
);

test.each([
	["Draft rápido", "Configurar serie"],
	["Torneo", "Torneo"],
	["Sandbox", "Sandbox"],
	["Campeones", "Campeones"],
	["Base de datos", "Base de datos"],
])("M2: %s opens its screen and returns to the menu", async (name, title) => {
	const user = await openMenu();
	await user.click(await screen.findByRole("button", { name }));
	await screen.findByRole("heading", { name: title, level: 1 });
	expect(sidebar()).toBeNull();
	await user.click(button("Menú principal"));
	await screen.findByRole("navigation", { name: "Menú principal" });
});

test("M6: Volver returns to the menu and reopening Settings restores its tab", async () => {
	const router = createAppRouter();
	const user = await openMenu("es-ES", router);
	await user.click(await screen.findByRole("button", { name: "Ajustes" }));
	await user.click(await screen.findByRole("tab", { name: "Sonido" }));
	expect(sidebar()).toBeNull();
	const entries = router.history.length;
	await user.click(button("Volver"));
	await screen.findByRole("navigation", { name: "Menú principal" });
	await user.click(button("Ajustes"));
	expect(
		(await screen.findByRole("tab", { name: "Sonido" })).getAttribute(
			"aria-selected",
		),
	).toBe("true");
	expect(router.history.length).toBe(entries);
});
