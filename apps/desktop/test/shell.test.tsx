import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import { WindowFrame } from "../src/renderer/title-bar";
import type { WindowControls } from "../src/shared/bridge";
import { fakeAssets } from "./fake-assets";
import { hostCore, renderWithCore } from "./season-core";

afterEach(cleanup);

async function openMenu(locale = "es-ES", router = createAppRouter()) {
	await renderWithCore(
		<AssetsProvider api={fakeAssets().api}>
			<WindowFrame controls={controls}>
				<RouterProvider router={router} />
			</WindowFrame>
		</AssetsProvider>,
		hostCore(),
		locale,
	);
	return userEvent.setup();
}

const controls: WindowControls = {
	minimize: vi.fn(),
	toggleMaximize: vi.fn(),
	close: vi.fn(),
	isMaximized: vi.fn().mockResolvedValue(false),
	canMinimize: vi.fn().mockResolvedValue(true),
	onMaximizedChange: vi.fn(() => () => {}),
};

const button = (name: string) => screen.getByRole("button", { name });
/** The page bar of a mode (#833): under the window title bar, never in it. */
const modeBar = async () => {
	const bar = await screen.findByRole("navigation", {
		name: "Secciones del modo",
	});
	const titleBar = screen
		.getAllByRole("banner")
		.find((each) => within(each).queryByText("Rift Legends"));
	expect(titleBar?.contains(bar)).toBe(false);
	expect(
		// biome-ignore lint/style/noNonNullAssertion: asserted just above
		within(titleBar!)
			.getAllByRole("button")
			.map((each) => each.getAttribute("aria-label")),
	).toEqual(["Minimizar", "Maximizar", "Cerrar"]);
	return bar;
};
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
			"Salir",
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
			"Quit",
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
	const bar = await modeBar();
	await user.click(within(bar).getByRole("button", { name: "Menú principal" }));
	await screen.findByRole("navigation", { name: "Menú principal" });
});

test("#1038: the mode bar's Menú principal uses the menu icon, not the house", async () => {
	const user = await openMenu();
	await user.click(await screen.findByRole("button", { name: "Sandbox" }));
	const bar = await modeBar();
	const icon = within(bar)
		.getByRole("button", { name: "Menú principal" })
		.querySelector("svg");
	expect(icon?.classList.contains("lucide-panels-top-left")).toBe(true);
	expect(icon?.classList.contains("lucide-house")).toBe(false);
});

test("#862: Salir closes the window as its X does, with no confirmation", async () => {
	vi.mocked(controls.close).mockClear();
	const user = await openMenu();
	const menu = await screen.findByRole("navigation", {
		name: "Menú principal",
	});
	await user.click(within(menu).getByRole("button", { name: "Salir" }));
	expect(controls.close).toHaveBeenCalledTimes(1);
	expect(screen.queryByRole("dialog")).toBeNull();
	expect(screen.queryByRole("alertdialog")).toBeNull();
});

test("#833: the Sandbox sections are tabs of its page bar, the active one marked", async () => {
	const user = await openMenu();
	await user.click(await screen.findByRole("button", { name: "Sandbox" }));
	await screen.findByRole("heading", { name: "Sandbox", level: 1 });
	const bar = await modeBar();
	const tab = (name: string) => within(bar).getByRole("button", { name });
	const current = () =>
		within(bar)
			.getAllByRole("button")
			.filter((each) => each.getAttribute("aria-current") === "page")
			.map((each) => each.textContent);
	expect(current()).toEqual(["Competición"]);
	await user.click(tab("Calendario"));
	await screen.findByRole("heading", { name: "Calendario", level: 1 });
	expect(current()).toEqual(["Calendario"]);
	await user.click(tab("Mercado"));
	await screen.findByRole("heading", { name: "Mercado", level: 1 });
	expect(current()).toEqual(["Mercado"]);
	await user.click(tab("Competición"));
	await screen.findByRole("heading", { name: "Sandbox", level: 1 });
	expect(current()).toEqual(["Competición"]);
	await user.click(tab("Menú principal"));
	await screen.findByRole("navigation", { name: "Menú principal" });
});

test("M6: Volver returns to the menu and reopening Settings restores its tab", async () => {
	const router = createAppRouter();
	const user = await openMenu("es-ES", router);
	await user.click(await screen.findByRole("button", { name: "Ajustes" }));
	await user.click(await screen.findByRole("tab", { name: "Sonido" }));
	expect(sidebar()).toBeNull();
	const entries = router.history.length;
	await user.click(
		within(await modeBar()).getByRole("button", { name: "Volver" }),
	);
	await screen.findByRole("navigation", { name: "Menú principal" });
	await user.click(button("Ajustes"));
	expect(
		(await screen.findByRole("tab", { name: "Sonido" })).getAttribute(
			"aria-selected",
		),
	).toBe("true");
	expect(router.history.length).toBe(entries);
});

test("#2254: only Torneo opens Settings from its bar, and Volver goes back to it", async () => {
	const user = await openMenu();
	await user.click(await screen.findByRole("button", { name: "Draft rápido" }));
	const bar = await modeBar();
	expect(within(bar).queryByRole("button", { name: "Ajustes" })).toBeNull();
	await user.click(within(bar).getByRole("button", { name: "Menú principal" }));
	await user.click(await screen.findByRole("button", { name: "Torneo" }));
	await user.click(
		within(await modeBar()).getByRole("button", { name: "Ajustes" }),
	);
	await screen.findByRole("heading", { name: "Ajustes", level: 1 });
	await user.click(
		within(await modeBar()).getByRole("button", { name: "Volver" }),
	);
	await screen.findByRole("heading", { name: "Torneo", level: 1 });
});
