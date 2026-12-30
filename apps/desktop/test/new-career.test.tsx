import { loadRealContent } from "@rift-legends/core";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import type { CareersApi } from "../src/shared/bridge";
import { careersCore } from "./careers-core";
import { fakeAssets, testCatalog } from "./fake-assets";
import { hostCore, renderWithCore } from "./season-core";

// Plan 28, N1 and N3 (#806) and §6 (#1506): «Nueva carrera» asks for the
// team, then «Ajustes de la carrera» for the name, ironman and sacking;
// «Empezar» creates the career and opens its home with the session that
// created it. The content is always the real one (#989): the fictional one
// comes only through the test seam (`?content=fictional`).

// Parsing the real content is not what any test here waits for.
beforeAll(() => {
	loadRealContent();
});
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
const next = () => screen.findByRole("button", { name: "Siguiente" });
const settingsTitle = () =>
	screen.findByRole("heading", { name: "Ajustes de la carrera", level: 1 });
/** Picks `option` of the two-option setting `name`. */
async function choose(
	user: ReturnType<typeof userEvent.setup>,
	name: string,
	option: "Sí" | "No",
) {
	await user.click(
		within(screen.getByRole("radiogroup", { name })).getByRole("radio", {
			name: option,
		}),
	);
}
/** Goes from the team to «Ajustes de la carrera», once the team is chosen. */
async function toSettings(user: ReturnType<typeof userEvent.setup>) {
	await chosenTeam();
	await user.click(await next());
	await settingsTitle();
}
/** The team the picker has chosen, once `career.teams` answered. */
const chosenTeam = async () =>
	(
		(await within(
			await screen.findByRole("radiogroup", { name: /^Equipos de |teams$/ }),
		).findByRole("radio", { checked: true })) as HTMLInputElement
	).value;

/** The radios of the chosen league's teams. */
const teamRadios = async () =>
	within(
		await screen.findByRole("radiogroup", { name: /^Equipos de |teams$/ }),
	).getAllByRole("radio") as HTMLInputElement[];

/** Picks a team of the league other than the chosen one. */
async function pickOtherTeam(user: ReturnType<typeof userEvent.setup>) {
	const other = (await teamRadios()).find(({ checked }) => !checked);
	if (!other) throw new Error("the league has a single team");
	await user.click(other);
}

async function createdCareers(api: CareersApi) {
	const listed = await api.list();
	if (!listed.ok) throw new Error("the careers could not be listed");
	return listed.careers;
}

describe("J1: the team step", () => {
	test("asks for the team only and goes on with Siguiente without creating anything", async () => {
		const { user, core } = await openScreen();
		await screen.findByRole("heading", { name: "Nueva carrera", level: 1 });
		expect(await chosenTeam()).toBe("forge");
		expect(screen.queryByRole("textbox", { name: "Nombre" })).toBeNull();
		expect(screen.queryByRole("radiogroup", { name: "Ironman" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Empezar" })).toBeNull();
		await user.click(await next());
		await settingsTitle();
		expect(core.send).not.toHaveBeenCalled();
	});

	test("offers no choice of content (#989)", async () => {
		const { user } = await openScreen();
		await chosenTeam();
		for (const _ of ["team", "settings"]) {
			expect(
				screen.queryByRole("radiogroup", { name: "Contenido" }),
			).toBeNull();
			for (const name of ["Real", "Ficticio"])
				expect(screen.queryByRole("radio", { name })).toBeNull();
			expect(screen.queryByText("Contenido")).toBeNull();
			if (screen.queryByRole("button", { name: "Siguiente" }))
				await toSettings(user);
		}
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
		await toSettings(user);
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
});

test("says that the clubs are loading, with no way on, until they arrive", async () => {
	const core = hostCore();
	let arrive = () => {};
	const arrived = new Promise<void>((resolve) => {
		arrive = resolve;
	});
	const query = core.query.getMockImplementation();
	core.query.mockImplementation(async (request) => {
		await arrived;
		return query?.(request) as never;
	});
	await openScreen("es-ES", { core, careers: careers.apis().careers });
	expect((await screen.findByRole("status")).textContent).toBe(
		"Cargando los clubes",
	);
	expect((await next()).hasAttribute("disabled")).toBe(true);
	arrive();
	expect(await chosenTeam()).toBe("forge");
	expect(screen.queryByText("Cargando los clubes")).toBeNull();
});

test.each(["open", "query"] as const)(
	"offers to try again when the clubs cannot be loaded (%s)",
	async (failing) => {
		const core = hostCore();
		core[failing].mockImplementationOnce(
			async () => ({ ok: false, error: { code: "internal-error" } }) as never,
		);
		const { user } = await openScreen("es-ES", {
			core,
			careers: careers.apis().careers,
		});
		await user.click(await screen.findByRole("button", { name: "Reintentar" }));
		expect(await chosenTeam()).toBe("forge");
		expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
		// The pressed button is gone: the title takes the focus.
		expect(document.activeElement).toBe(
			screen.getByRole("heading", { name: "Nueva carrera", level: 1 }),
		);
	},
);

describe("J2: the settings step", () => {
	test.each([
		[
			"es-ES",
			"Siguiente",
			"Ajustes de la carrera",
			"Nombre",
			"Despido y cambios de club",
			"No",
			"Sí",
			"No se pueden restaurar copias, salvo para recuperar una carrera dañada.",
			"La directiva puede despedirte si incumples sus objetivos, y otros clubes pueden ofrecerte su banquillo.",
			"Volver",
			"Empezar",
		],
		[
			"en-US",
			"Next",
			"Career settings",
			"Name",
			"Sacking and club changes",
			"No",
			"Yes",
			"Backups cannot be restored, except to recover a damaged career.",
			"The board can sack you if you miss its objectives, and other clubs can offer you their bench.",
			"Back",
			"Start",
		],
	])(
		"shows the team, the name, ironman off and sacking on in %s",
		async (locale, nextLabel, title, name, sacking, off, on, ironmanNote, sackingNote, back, begin) => {
			const { user } = await openScreen(locale);
			await chosenTeam();
			await user.click(await screen.findByRole("button", { name: nextLabel }));
			await screen.findByRole("heading", { name: title, level: 1 });
			expect(screen.getByRole("textbox", { name })).toBeTruthy();
			const ironman = screen.getByRole("radiogroup", { name: "Ironman" });
			expect(
				within(ironman).getByRole("radio", { name: off, checked: true }),
			).toBeTruthy();
			const sack = screen.getByRole("radiogroup", { name: sacking });
			expect(
				within(sack).getByRole("radio", { name: on, checked: true }),
			).toBeTruthy();
			expect(screen.getByText(ironmanNote)).toBeTruthy();
			expect(screen.getByText(sackingNote)).toBeTruthy();
			expect(screen.getByRole("button", { name: back })).toBeTruthy();
			expect(screen.getByRole("button", { name: begin })).toBeTruthy();
		},
	);

	test("names the chosen team", async () => {
		const { user } = await openScreen();
		await chosenTeam();
		const checked = (await teamRadios()).find((radio) => radio.checked);
		const teamName = checked?.getAttribute("aria-label")?.split(",")[0];
		if (!teamName) throw new Error("no team is chosen");
		await toSettings(user);
		expect(
			screen.getByRole("region", { name: "Equipo elegido" }).textContent,
		).toContain(teamName);
	});

	test("keeps 60 characters of the name at most", async () => {
		const { user } = await openScreen();
		await toSettings(user);
		const field = (await nameField()) as HTMLInputElement;
		await user.type(field, "a".repeat(70));
		expect(field.value).toBe("a".repeat(60));
	});

	test("J6: moves the focus to the title of each step", async () => {
		const { user } = await openScreen();
		await toSettings(user);
		expect(document.activeElement).toBe(await settingsTitle());
		await user.click(screen.getByRole("button", { name: "Volver" }));
		expect(document.activeElement).toBe(
			await screen.findByRole("heading", { name: "Nueva carrera", level: 1 }),
		);
	});
});

describe("J3: Empezar", () => {
	test("with an empty name names the career after its team and year, and opens its home", async () => {
		const { user, router, core, careers: api } = await openScreen();
		const team = await chosenTeam();
		await toSettings(user);
		const field = (await nameField()) as HTMLInputElement;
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
					sacking: true,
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

	test.each([
		[false, false],
		[false, true],
		[true, false],
		[true, true],
	])("sends ironman %s and sacking %s as chosen", async (ironman, sacking) => {
		const { user, core, careers: api } = await openScreen();
		await toSettings(user);
		await choose(user, "Ironman", ironman ? "Sí" : "No");
		await choose(user, "Despido y cambios de club", sacking ? "Sí" : "No");
		await user.click(start());
		await screen.findByRole("heading", { name: "Inicio", level: 1 });
		expect(core.send).toHaveBeenCalledWith(
			expect.objectContaining({
				kind: "career.create",
				payload: expect.objectContaining({ ironman, sacking }),
			}),
		);
		expect(await createdCareers(api)).toEqual([
			expect.objectContaining({ ironman }),
		]);
	});

	test("accepts two careers with the same name", async () => {
		const { user, router, careers: api } = await openScreen();
		for (const _ of [1, 2]) {
			await toSettings(user);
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
});

test("«Al azar» creates the same career as choosing that club by hand (#2240)", async () => {
	const createdWith = async (
		choose: (user: ReturnType<typeof userEvent.setup>) => Promise<void>,
	) => {
		const { user, core } = await openScreen();
		await chosenTeam();
		await choose(user);
		const team = await chosenTeam();
		await toSettings(user);
		await user.click(start());
		await vi.waitFor(() => expect(core.send).toHaveBeenCalled());
		const [command] = core.send.mock.calls[0] ?? [];
		cleanup();
		// The seed is each career's own.
		return {
			team,
			command: {
				...command,
				payload: { ...(command?.payload as object), seed: 0 },
			},
		};
	};
	const drawn = await createdWith((user) =>
		user.click(screen.getByRole("button", { name: "Al azar" })),
	);
	expect(drawn.team).not.toBe("forge");
	const byHand = await createdWith(async (user) => {
		const option = (await teamRadios()).find(
			({ value }) => value === drawn.team,
		);
		await user.click(option as Element);
	});
	expect(byHand).toEqual(drawn);
	expect(byHand.command).toMatchObject({
		kind: "career.create",
		payload: { team: drawn.team },
	});
});

describe("J4: Volver", () => {
	test("keeps the team, and the name and settings when going on again", async () => {
		const { user } = await openScreen();
		await toSettings(user);
		await user.type(await nameField(), "Mía");
		await choose(user, "Ironman", "Sí");
		await choose(user, "Despido y cambios de club", "No");
		await user.click(screen.getByRole("button", { name: "Volver" }));
		await screen.findByRole("heading", { name: "Nueva carrera", level: 1 });
		await pickOtherTeam(user);
		const picked = await chosenTeam();
		await user.click(await next());
		await settingsTitle();
		expect(((await nameField()) as HTMLInputElement).value).toBe("Mía");
		for (const [name, option] of [
			["Ironman", "Sí"],
			["Despido y cambios de club", "No"],
		] as const)
			expect(
				within(screen.getByRole("radiogroup", { name })).getByRole("radio", {
					name: option,
					checked: true,
				}),
			).toBeTruthy();
		await user.click(screen.getByRole("button", { name: "Volver" }));
		expect(await chosenTeam()).toBe(picked);
	});

	test("a new team changes the default name, not a written one", async () => {
		const { user } = await openScreen();
		await toSettings(user);
		const first = ((await nameField()) as HTMLInputElement).placeholder;
		await user.click(screen.getByRole("button", { name: "Volver" }));
		await chosenTeam();
		await pickOtherTeam(user);
		await user.click(await next());
		await settingsTitle();
		expect(((await nameField()) as HTMLInputElement).placeholder).not.toBe(
			first,
		);
	});
});

describe("J5: refusals", () => {
	test("shows a name the core refuses next to the name and stays", async () => {
		const { user, router, careers: api } = await openScreen();
		await toSettings(user);
		const field = await nameField();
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

	test("says when the core refuses the team, which is chosen again with Volver", async () => {
		const { user } = await openScreen("es-ES", {
			core: hostCore((command, send) =>
				command.kind === "career.create"
					? send({
							...command,
							payload: { ...(command.payload as object), team: "nobody" },
						})
					: send(),
			),
			careers: careers.apis().careers,
		});
		await toSettings(user);
		await user.click(start());
		const message = "Ese equipo no está en el contenido de la carrera.";
		expect(
			within(screen.getByRole("region", { name: "Equipo elegido" })).getByText(
				message,
			),
		).toBeTruthy();
		await user.click(screen.getByRole("button", { name: "Volver" }));
		expect(await screen.findByText(message)).toBeTruthy();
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
