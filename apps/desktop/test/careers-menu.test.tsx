import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import { careersCore } from "./careers-core";
import { fakeAssets } from "./fake-assets";
import { renderWithCore } from "./season-core";

// Plan 28, #807: «Continuar» and «Cargar» in the main menu (L4, M1).

afterEach(cleanup);

const careers = careersCore();

async function openMenu(locale = "es-ES") {
	const apis = careers.apis();
	const router = createAppRouter();
	await renderWithCore(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={router} />
		</AssetsProvider>,
		apis.core,
		locale,
		"fictional",
		apis.careers,
	);
	const menu = await screen.findByRole("navigation", {
		name: locale === "es-ES" ? "Menú principal" : "Main menu",
	});
	return { user: userEvent.setup(), router, menu, ...apis };
}

const careerTile = async (name = "Carrera") =>
	within(await screen.findByRole("region", { name }));

test.each([
	["es-ES", "Carrera", "Continuar", "Nueva", "Cargar"],
	["en-US", "Career", "Continue", "New", "Load"],
])(
	"M1: with saved careers the career tile offers Continue, New and Load in %s",
	async (locale, career, resume, start, load) => {
		careers.create({ name: "Forge 2026" });
		await openMenu(locale);
		const tile = await careerTile(career);
		await tile.findByRole("button", { name: resume });
		expect(
			tile.getAllByRole("button").map(({ textContent }) => textContent),
		).toEqual([resume, start, load]);
		expect(tile.queryByText(/Próximamente|Coming soon/)).toBeNull();
	},
);

test("L4: Continuar opens the last opened career that can be opened", async () => {
	const [older, newer, newest] = careers.create(
		{ name: "Antigua" },
		{ name: "Reciente" },
		{ name: "Futura" },
	);
	careers.opened(older as string, "2026-11-01T12:00:00.000Z");
	careers.opened(newer as string, "2026-11-20T12:00:00.000Z");
	careers.opened(newest as string, "2026-12-01T12:00:00.000Z");
	careers.tooNew(newest as string);
	const { user, core, router } = await openMenu();
	await user.click(
		await (await careerTile()).findByRole("button", { name: "Continuar" }),
	);
	await screen.findByRole("heading", { name: "Inicio", level: 1 });
	expect(core.send.mock.calls.map(([command]) => command.payload)).toEqual([
		{ id: newer },
	]);
	expect(router.state.location.pathname).toBe("/carrera");
});

test("L4: Continuar waits for the refreshed list before opening the last opened career", async () => {
	const [older, newer] = careers.create(
		{ name: "Antigua" },
		{ name: "Reciente" },
	);
	careers.opened(older as string, "2026-11-01T12:00:00.000Z");
	careers.opened(newer as string, "2026-11-20T12:00:00.000Z");
	const { user, careers: api, core } = await openMenu();
	const tile = await careerTile();
	await tile.findByRole("button", { name: "Continuar" });
	// The older one is opened elsewhere while the menu is away, and the list
	// that tells so is still on its way when the menu comes back.
	await user.click(tile.getByRole("button", { name: "Cargar" }));
	await screen.findByRole("heading", { name: "Cargar carrera", level: 1 });
	careers.opened(older as string, "2026-12-01T12:00:00.000Z");
	const held = api.list.getMockImplementation();
	let release = () => {};
	api.list.mockImplementation(
		() =>
			new Promise((resolve) => {
				release = () => resolve(held?.() as never);
			}),
	);
	await user.click(screen.getByRole("button", { name: "Menú principal" }));
	const resume = await (await careerTile()).findByRole("button", {
		name: "Continuar",
	});
	expect(resume.getAttribute("aria-disabled")).toBe("true");
	await user.click(resume);
	expect(core.send).not.toHaveBeenCalled();
	api.list.mockImplementation(held as never);
	release();
	await waitFor(() =>
		expect(resume.getAttribute("aria-disabled")).not.toBe("true"),
	);
	await user.click(resume);
	await screen.findByRole("heading", { name: "Inicio", level: 1 });
	expect(core.send.mock.calls.map(([command]) => command.payload)).toEqual([
		{ id: older },
	]);
});

test("L4: with no career that can be opened, Continuar does not appear but Cargar does", async () => {
	const [id] = careers.create({ name: "Futura" });
	careers.tooNew(id as string);
	careers.damaged("roto");
	await openMenu();
	const tile = await careerTile();
	await tile.findByRole("button", { name: "Cargar" });
	expect(tile.queryByRole("button", { name: "Continuar" })).toBeNull();
});

test("L4: a career that fails to open says so in the career tile", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	const { user } = await openMenu();
	const tile = await careerTile();
	const resume = await tile.findByRole("button", { name: "Continuar" });
	// The file breaks after the menu listed it.
	careers.damaged(id as string);
	await user.click(resume);
	expect((await tile.findByRole("alert")).textContent).toBe(
		"Esta carrera está dañada y no se puede abrir.",
	);
	expect(
		screen.getByRole("navigation", { name: "Menú principal" }),
	).toBeTruthy();
});

test("Cargar opens the load screen and Menú principal comes back", async () => {
	careers.create({ name: "Forge 2026" });
	const { user } = await openMenu();
	await user.click(
		await (await careerTile()).findByRole("button", { name: "Cargar" }),
	);
	await screen.findByRole("heading", { name: "Cargar carrera", level: 1 });
	await user.click(screen.getByRole("button", { name: "Menú principal" }));
	await screen.findByRole("navigation", { name: "Menú principal" });
});

test("Nueva opens the new career screen and Menú principal comes back", async () => {
	const { user } = await openMenu();
	await user.click(
		await (await careerTile()).findByRole("button", { name: "Nueva" }),
	);
	await screen.findByRole("heading", { name: "Nueva carrera", level: 1 });
	await user.click(screen.getByRole("button", { name: "Menú principal" }));
	await screen.findByRole("navigation", { name: "Menú principal" });
});
