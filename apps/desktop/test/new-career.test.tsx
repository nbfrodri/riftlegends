import { loadRealContent } from "@rift-legends/core";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import type { CareersApi } from "../src/shared/bridge";
import { careersCore } from "./careers-core";
import { fakeAssets, testCatalog } from "./fake-assets";
import { hostCore, renderWithCore } from "./season-core";

// Plan 28, N1 and N3 (#806): «Nueva carrera» asks for a name, the team and
// ironman; «Empezar» creates the career and opens its home with the session
// that created it. The content is always the real one (#989): the fictional
// one comes only through the test seam (`?content=fictional`).

afterEach(cleanup);

const careers = careersCore();

async function openScreen(
	locale = "es-ES",
	apis: {
		core: ReturnType<typeof hostCore>;
		careers: CareersApi;
	} = careers.apis(),
	content: "fictional" | "real" = "fictional",
) {
	const router = createAppRouter("/nueva-carrera");
	// The real content opens past the startup screen with its assets ready.
	const assets =
		content === "real"
			? fakeAssets(
					{ state: "ready", version: "16.23" },
					testCatalog(loadRealContent().draft.champions.map(({ id }) => id)),
				)
			: fakeAssets();
	await renderWithCore(
		<AssetsProvider api={assets.api}>
			<RouterProvider router={router} />
		</AssetsProvider>,
		apis.core,
		locale,
		content,
		apis.careers,
	);
	return { user: userEvent.setup(), router, ...apis };
}

const nameField = () => screen.findByRole("textbox", { name: "Nombre" });
const start = () => screen.getByRole("button", { name: "Empezar" });
/** The team the picker has chosen, once `career.teams` answered. */
const chosenTeam = async () =>
	(
		(await within(
			await screen.findByRole("radiogroup", { name: /^Equipos de |teams$/ }),
		).findByRole("radio", { checked: true })) as HTMLInputElement
	).value;

async function createdCareers(api: CareersApi) {
	const listed = await api.list();
	if (!listed.ok) throw new Error("the careers could not be listed");
	return listed.careers;
}

describe("N1: the screen", () => {
	test.each([
		[
			"es-ES",
			"Nueva carrera",
			"Nombre",
			"No",
			"No se pueden restaurar copias, salvo para recuperar una carrera dañada.",
			"Empezar",
		],
		[
			"en-US",
			"New career",
			"Name",
			"No",
			"Backups cannot be restored, except to recover a damaged career.",
			"Start",
		],
	])(
		"asks for a name, a team and ironman, off, in %s",
		async (locale, title, name, off, note, begin) => {
			await openScreen(locale);
			await screen.findByRole("heading", { name: title, level: 1 });
			expect(await screen.findByRole("textbox", { name })).toBeTruthy();
			const ironman = screen.getByRole("radiogroup", { name: "Ironman" });
			expect(
				within(ironman).getByRole("radio", { name: off, checked: true }),
			).toBeTruthy();
			expect(screen.getByText(note)).toBeTruthy();
			expect(await chosenTeam()).toBe("forge");
			expect(screen.getByRole("button", { name: begin })).toBeTruthy();
		},
	);

	test("offers no choice of content (#989)", async () => {
		await openScreen();
		await chosenTeam();
		expect(screen.queryByRole("radiogroup", { name: "Contenido" })).toBeNull();
		for (const name of ["Real", "Ficticio"])
			expect(screen.queryByRole("radio", { name })).toBeNull();
		expect(screen.queryByText("Contenido")).toBeNull();
	});

	test("lists the real teams, the first one picked, and creates a real career", async () => {
		const { user, core } = await openScreen(
			"es-ES",
			{ core: hostCore(), careers: careers.apis().careers },
			"real",
		);
		const leagues = await screen.findByRole("radiogroup", { name: "Liga" });
		expect(
			await within(leagues).findByRole("radio", { name: "LCK", checked: true }),
		).toBeTruthy();
		expect(await chosenTeam()).toBe("Gen.G");
		await user.click(start());
		await vi.waitFor(() =>
			expect(core.send).toHaveBeenCalledWith(
				expect.objectContaining({
					kind: "career.create",
					payload: expect.objectContaining({ team: "Gen.G", content: "real" }),
				}),
			),
		);
	});

	test("keeps 60 characters of the name at most", async () => {
		const { user } = await openScreen();
		const field = (await nameField()) as HTMLInputElement;
		await user.type(field, "a".repeat(70));
		expect(field.value).toBe("a".repeat(60));
	});
});

describe("N1: Empezar", () => {
	test("with an empty name names the career after its team and year, and opens its home", async () => {
		const { user, router, core, careers: api } = await openScreen();
		const field = (await nameField()) as HTMLInputElement;
		const team = await chosenTeam();
		expect(field.placeholder).toMatch(/^.+ 2026$/);
		await user.click(start());
		await screen.findByRole("heading", { name: "Inicio", level: 1 });
		expect(router.state.location.pathname).toBe("/carrera");
		const sent = core.send.mock.calls.map(([command]) => command);
		expect(sent).toEqual([
			expect.objectContaining({
				kind: "career.create",
				expectedPosition: 0,
				payload: {
					team,
					content: "fictional",
					seed: expect.any(Number),
					name: field.placeholder,
					ironman: false,
				},
			}),
		]);
		expect(router.state.location.search).toEqual({
			session: sent[0]?.sessionId,
		});
		expect(await createdCareers(api)).toEqual([
			expect.objectContaining({ name: field.placeholder, ironman: false }),
		]);
	});

	test("accepts two careers with the same name", async () => {
		const { user, router, careers: api } = await openScreen();
		for (const _ of [1, 2]) {
			await user.type(await nameField(), "  Mi carrera  ");
			await user.click(start());
			await screen.findByRole("heading", { name: "Inicio", level: 1 });
			await router.navigate({ to: "/nueva-carrera" });
		}
		const saved = await createdCareers(api);
		expect(
			saved.map((career) => ("name" in career ? career.name : null)),
		).toEqual(["Mi carrera", "Mi carrera"]);
		expect(new Set(saved.map(({ id }) => id)).size).toBe(2);
	});

	test("N3: saves ironman when it is chosen", async () => {
		const { user, careers: api } = await openScreen();
		await chosenTeam();
		await user.click(
			within(screen.getByRole("radiogroup", { name: "Ironman" })).getByRole(
				"radio",
				{ name: "Sí" },
			),
		);
		await user.click(start());
		await screen.findByRole("heading", { name: "Inicio", level: 1 });
		expect(await createdCareers(api)).toEqual([
			expect.objectContaining({ ironman: true }),
		]);
	});

	test("shows a name the core refuses next to the name and stays", async () => {
		const { user, router, careers: api } = await openScreen();
		const field = await nameField();
		await chosenTeam();
		// Only a renderer that ignores the field's limit could send it.
		field.removeAttribute("maxlength");
		await user.type(field, "a".repeat(61));
		await user.click(start());
		const message = "El nombre admite hasta 60 caracteres.";
		expect(await screen.findByText(message)).toBeTruthy();
		expect(field.getAttribute("aria-invalid")).toBe("true");
		expect(
			screen.getByRole("textbox", { description: message, name: "Nombre" }),
		).toBe(field);
		expect(router.state.location.pathname).toBe("/nueva-carrera");
		expect(await createdCareers(api)).toEqual([]);
	});
});

test("N3: ironman is not a setting", async () => {
	const router = createAppRouter("/ajustes");
	await renderWithCore(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={router} />
		</AssetsProvider>,
		hostCore(),
		"es-ES",
	);
	const user = userEvent.setup();
	const tabs = await screen.findAllByRole("tab");
	for (const tab of tabs) {
		await user.click(tab);
		expect(screen.queryByText(/ironman/i)).toBeNull();
	}
});
