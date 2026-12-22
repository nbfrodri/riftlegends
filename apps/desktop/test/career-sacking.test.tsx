import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { mySeries } from "../src/renderer/settings/my-series";
import { careersCore, type SavedState } from "./careers-core";
import { openCareer } from "./open-career";

// Plan 14 §6 (#1104), with the real core and a fictional career whose saved
// state is changed: the board's trust on Inicio (T4), the offers (U2, U3), the
// wait after a sacking and the end of the career (W2, W3, W5), «Tu
// trayectoria» (Y4) and the option an old career turns on once (I6).

afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	mySeries.set("simulate");
});

const careers = careersCore();

const offer = (team: string, day = 30) => ({
	offerId: `offer-2026-0-${team}`,
	team,
	expires: day,
	kind: "preseason" as const,
});

type Core = Awaited<ReturnType<typeof openCareer>>["core"];

/** Keeps the core's answers to `kind` waiting until the returned call. */
function hold(core: Core, kind: string) {
	const query = core.query.getMockImplementation();
	if (!query) throw new Error("no query");
	let release = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	core.query.mockImplementation(async (request) => {
		if (request.kind === kind) await gate;
		return query(request);
	});
	return release;
}

/** A saved career of Forge with `change` made to its state. */
function saved(change: (state: SavedState) => void) {
	const [id] = careers.create({ name: "Forge 2026", league: 4 });
	careers.edit(id as string, change);
	return id as string;
}

const badYear = (season: number) => ({
	season,
	objectives: [
		{ id: "a", met: false },
		{ id: "b", met: false },
		{ id: "c", met: true },
	],
});

const region = (name: string) => screen.findByRole("region", { name });
const dialog = (name: string | RegExp) =>
	screen.findByRole("dialog", { name }, { timeout: 30_000 });
const button = (
	name: string | RegExp,
	within_: Pick<typeof screen, "getByRole"> = screen,
) => within_.getByRole("button", { name });

describe("T4: the board's trust on Inicio", () => {
	test("shows its value, what moved it and announces it", async () => {
		saved((state) => {
			state.history = [badYear(2025)];
		});
		await openCareer(careers);
		const trust = within(await region("Confianza de la directiva"));
		const meter = trust.getByRole("meter", {
			name: "Confianza de la directiva",
		});
		expect(meter.getAttribute("aria-valuetext")).toBe("Baja, 37 %");
		expect(trust.getByText("Baja, 37 %")).toBeTruthy();
		expect(
			trust.getByText("Temporada 2025: 1 de 3 objetivos cumplidos"),
		).toBeTruthy();
		expect(trust.getByText("Pierde 63 puntos")).toBeTruthy();
		expect(trust.queryByText(/primer año/)).toBeNull();
	});

	test("an objective under way on arrival, missed, says why it does not count", async () => {
		saved((state) => {
			state.history = [{ season: 2025, objectives: [] }];
		});
		await openCareer(careers);
		const trust = within(await region("Confianza de la directiva"));
		expect(
			trust.getByText(
				"Temporada 2025: lo que fallaste ya había empezado a tu llegada, así que no cuenta",
			),
		).toBeTruthy();
		expect(trust.queryByText(/0 de 0/)).toBeNull();
	});

	test.each([
		["es-ES", "Confianza de la directiva", "1 de 1 objetivo cumplido"],
		["en-US", "Board trust", "1 of 1 objective met"],
	])(
		"counts a single objective in the singular (%s)",
		async (locale, name, text) => {
			saved((state) => {
				state.history = [
					{ season: 2025, objectives: [{ id: "a", met: true }] },
				];
			});
			await openCareer(careers, locale);
			const trust = within(await region(name));
			expect(trust.getByText(new RegExp(`${text}$`))).toBeTruthy();
		},
	);

	test("full in the first year, which it says is protected", async () => {
		saved(() => {});
		await openCareer(careers);
		const trust = within(await region("Confianza de la directiva"));
		expect(trust.getByText("Alta, 100 %")).toBeTruthy();
		expect(
			trust.getByText(
				"Es tu primer año en el club: la directiva no puede despedirte.",
			),
		).toBeTruthy();
	});

	test("with the option off there is no meter nor a way to turn it on", async () => {
		saved((state) => {
			state.sacking = false;
		});
		await openCareer(careers);
		await region("Objetivos");
		expect(screen.queryByRole("meter")).toBeNull();
		expect(screen.queryByRole("button", { name: "Activar" })).toBeNull();
	});
});

test("I6: a career from before the option turns it on once, after a warning", async () => {
	saved((state) => {
		state.sacking = false;
		state.sackingChosen = false;
	});
	const { user } = await openCareer(careers);
	const option = within(await region("Despido y cambios de club"));
	await user.click(button("Activar", option));
	const warning = await screen.findByRole("alertdialog", {
		description: /No podrás desactivarlo/,
	});
	await user.click(button("Cancelar", within(warning)));
	expect(screen.queryByRole("meter")).toBeNull();
	await user.click(button("Activar", option));
	await user.click(
		button("Activar", within(await screen.findByRole("alertdialog"))),
	);
	expect(await region("Confianza de la directiva")).toBeTruthy();
	expect(
		screen.queryByRole("region", { name: "Despido y cambios de club" }),
	).toBeNull();
});

describe("U2: offers with a club", () => {
	test("are told on Inicio; accepting says what follows and opens the new board's meeting", async () => {
		saved((state) => {
			state.offers = [offer("shoal"), offer("breakwater")];
		});
		const { user, sidebar } = await openCareer(careers);
		expect(
			await screen.findByText("Tienes 2 ofertas de otros clubes"),
		).toBeTruthy();
		await user.click(button("Ver ofertas"));
		const offers = within(await dialog("Ofertas de otros clubes"));
		expect(offers.getAllByRole("row")).toHaveLength(3);
		const [, first] = offers.getAllByRole("row");
		expect(first?.textContent).toMatch(
			/Liga Rift.*de 4.*El de tu región.*31 ene/,
		);
		expect(offers.getByRole("meter", { name: "Tu reputación" })).toBeTruthy();

		const [accept] = offers.getAllByRole("button", { name: /^Aceptar/ });
		const club = accept
			?.getAttribute("aria-label")
			?.replace("Aceptar la oferta de ", "") as string;
		await user.click(accept as HTMLElement);
		const confirm = await dialog(`¿Aceptar la oferta de ${club}?`);
		await waitFor(() =>
			expect(document.activeElement).toBe(within(confirm).getByRole("heading")),
		);
		expect(within(confirm).getByText(/^Dejas /)).toBeTruthy();
		expect(within(confirm).getByText("La otra oferta caduca.")).toBeTruthy();
		await user.click(button("Volver", within(confirm)));
		await user.click(
			button(`Aceptar la oferta de ${club}`, within(await dialog(/^Ofertas/))),
		);
		await user.click(button("Aceptar oferta"));

		const meeting = await dialog("Reunión con la directiva");
		expect(within(meeting).getAllByRole("listitem").length).toBeGreaterThan(0);
		await user.click(button("Cerrar", within(meeting)));
		expect(await sidebar.findByText(club)).toBeTruthy();
		expect(screen.queryByText(/^Tienes .* ofertas/)).toBeNull();
	});

	test("C6: Continuar does not stop at them", async () => {
		saved((state) => {
			state.offers = [offer("shoal", 300)];
		});
		const { user, core, next } = await openCareer(careers);
		await screen.findByText("Tienes 1 oferta de otro club");
		await next();
		const meeting = await dialog("Reunión con la directiva");
		await user.click(button("Cerrar", within(meeting)));
		await next();
		// The run plays on to the first verdict, with the offer still open.
		await dialog("Reunión con la directiva");
		expect(
			core.send.mock.calls.some(([{ kind }]) => kind === "season.playDay"),
		).toBe(true);
		expect(screen.queryByRole("dialog", { name: /^Ofertas/ })).toBeNull();
		expect(screen.getByText("Tienes 1 oferta de otro club")).toBeTruthy();
	});

	test("declining the last one keeps the club and moves the focus to Continuar", async () => {
		saved((state) => {
			state.offers = [offer("shoal")];
		});
		const { user, sidebar } = await openCareer(careers);
		await user.click(
			await screen.findByRole("button", { name: "Ver ofertas" }),
		);
		await user.click(button(/^Rechazar la oferta de/));
		expect(screen.getByText(/^Sigues en /)).toBeTruthy();
		await user.click(button("Rechazar oferta"));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		await waitFor(() =>
			expect(document.activeElement).toBe(button("Continuar", sidebar)),
		);
	});

	test("while Continuar asks the board, they cannot be opened nor a second run start", async () => {
		saved((state) => {
			state.offers = [offer("shoal")];
		});
		const { user, sidebar, core, next } = await openCareer(careers);
		const open = await screen.findByRole("button", { name: "Ver ofertas" });
		const release = hold(core, "career.overview");
		const asked = () =>
			core.query.mock.calls.filter(([{ kind }]) => kind === "career.overview")
				.length;
		const before = asked();
		await next();
		await user.click(open);
		expect(screen.queryByRole("dialog")).toBeNull();
		await next();
		await user.click(button("Un día", sidebar));
		expect(asked() - before).toBe(1);
		release();
		await dialog("Reunión con la directiva");
	});

	test("a reopened career with a series waiting does not let them be accepted", async () => {
		const id = saved(() => {});
		careers.playToSeries(id);
		careers.edit(id, (state) => {
			state.offers = [offer("shoal", 300)];
		});
		const { user } = await openCareer(careers);
		await user.click(
			await screen.findByRole("button", { name: "Ver ofertas" }),
		);
		const offers = within(await dialog(/^Ofertas/));
		expect(
			button(/^Aceptar la oferta de/, offers).hasAttribute("disabled"),
		).toBe(true);
		expect(offers.getByText(/^Para cambiar de club, juega antes/)).toBeTruthy();
	});

	test("a refused answer is not told on the next confirmation", async () => {
		saved((state) => {
			state.offers = [offer("shoal")];
		});
		const { user, core } = await openCareer(careers);
		await user.click(
			await screen.findByRole("button", { name: "Ver ofertas" }),
		);
		core.send.mockResolvedValueOnce({
			ok: false,
			error: { code: "wrong-action", params: {} },
		} as never);
		await user.click(button(/^Aceptar la oferta de/));
		await user.click(button("Aceptar oferta"));
		expect((await screen.findByRole("alert")).textContent).toMatch(
			/^Para cambiar de club/,
		);
		await user.click(button("Volver"));
		await user.click(button(/^Rechazar la oferta de/));
		expect(screen.queryByRole("alert")).toBeNull();
	});

	test("a board with every objective decided still introduces itself, and the club leaves none undecided", {
		timeout: 60_000,
	}, async () => {
		const id = saved(() => {});
		careers.playSeason(id);
		careers.edit(id, (state) => {
			state.offers = [offer("shoal", 400)];
		});
		const { user, sidebar } = await openCareer(careers);
		await user.click(
			await screen.findByRole("button", { name: "Ver ofertas" }),
		);
		await user.click(button(/^Aceptar la oferta de/));
		await user.click(button("Aceptar oferta"));
		const none =
			"Los objetivos de esta temporada ya estaban decididos a tu llegada. Tendrás otros la próxima.";
		const meeting = within(await dialog("Reunión con la directiva"));
		expect(meeting.getByText(none)).toBeTruthy();
		await user.click(button("Cerrar", meeting));
		expect(within(await region("Objetivos")).getByText(none)).toBeTruthy();
		expect(screen.getAllByText(none)).toHaveLength(1);
		expect(screen.queryByText(/0 de 0/)).toBeNull();

		await user.click(button("Tu trayectoria", sidebar));
		const [, shoal] = within(await region("Clubes")).getAllByRole("row");
		const cells = within(shoal as HTMLElement).getAllByRole("cell");
		expect(cells[2]?.textContent).toBe("Ninguno");
	});
});

describe("the wait after a sacking", () => {
	const sackedIn = (season: number, offers = [offer("shoal")]) =>
		saved((state) => {
			state.sacked = { season, reason: "repeated" };
			state.offers = offers;
		});

	test("U3: Inicio says it and Continuar opens the offers until all are answered", async () => {
		sackedIn(2026);
		const { user, sidebar, next } = await openCareer(careers);
		const waiting = within(await region("Sin equipo"));
		expect(waiting.getByText(/te ha despedido$/)).toBeTruthy();
		expect(waiting.getByText("Tienes 1 oferta por responder.")).toBeTruthy();
		expect(sidebar.getByText("Sin equipo")).toBeTruthy();
		expect(screen.queryByRole("region", { name: "Próxima serie" })).toBeNull();
		expect(await region("Tu reputación")).toBeTruthy();
		expect(
			sidebar.getByRole("button", {
				name: "Continuar",
				description: "Responde a todas las ofertas para seguir.",
			}),
		).toBeTruthy();
		await next();
		await user.click(
			button(/^Rechazar la oferta de/, within(await dialog(/^Ofertas/))),
		);
		expect(
			screen.getByText(
				/Puedes recibir ofertas hasta el inicio de la temporada 2027/,
			),
		).toBeTruthy();
		await user.click(button("Rechazar oferta"));
		expect(
			await waiting.findByText(/avanza hasta la próxima oferta/),
		).toBeTruthy();
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	});

	test("a declined offer is gone at once, and the other is told as the last", async () => {
		sackedIn(2025, [offer("shoal"), offer("breakwater")]);
		const { user, core, next } = await openCareer(careers);
		await next();
		const offers = within(await dialog(/^Ofertas/));
		const release = hold(core, "career.offers");
		const [first] = offers.getAllByRole("button", { name: /^Rechazar la/ });
		await user.click(first as HTMLElement);
		expect(screen.getByText("Te queda 1 oferta por responder.")).toBeTruthy();
		await user.click(button("Rechazar oferta"));
		await user.click(
			await screen.findByRole("button", { name: /^Rechazar la oferta de/ }),
		);
		expect(screen.getByText(/^Es tu última oferta/)).toBeTruthy();
		release();
	});

	test("W3 and W5: the last offer warns of the end; the ended career opens on its summary and its clubs", {
		timeout: 60_000,
	}, async () => {
		const id = sackedIn(2026, []);
		careers.playSeason(id);
		const { user, sidebar, next } = await openCareer(careers);
		// The preseason the wait ends with; its draw may leave no offer.
		await next();
		await screen.findByText(
			/^(No te queda ninguna oferta|Tienes \d ofertas? por responder)/,
		);
		for (;;) {
			const [decline] = screen.queryAllByRole("button", {
				name: /^Rechazar la oferta de/,
			});
			if (!decline) break;
			const last =
				screen.getAllByRole("button", { name: /^Rechazar la/ }).length === 1;
			await user.click(decline);
			expect(screen.queryByText(/^Es tu última oferta/) !== null).toBe(last);
			await user.click(button("Rechazar oferta"));
			await waitFor(() =>
				expect(screen.queryByRole("button", { name: "Volver" })).toBeNull(),
			);
		}
		await screen.findByText(/^No te queda ninguna oferta/);
		await next();
		expect(await screen.findByText("Fin de la carrera")).toBeTruthy();

		await user.click(button("Menú principal", sidebar));
		await user.click(
			await within(
				await screen.findByRole("region", { name: "Carrera" }),
			).findByRole("button", { name: "Continuar" }),
		);
		const summary = within(await region("Resumen"));
		expect(
			summary.getByText("Empezó la temporada 2027 y seguías sin equipo."),
		).toBeTruthy();
		expect(within(await region("Clubes")).getAllByRole("row")).toHaveLength(2);
		const proceed = screen.getByRole("button", {
			name: "Continuar",
			description: "La carrera ha terminado.",
		});
		expect(proceed.getAttribute("aria-disabled")).toBe("true");
	});
});

test("U1: the meeting tells the sacking with its verdict and reason, and Inicio goes on without a club", {
	timeout: 60_000,
}, async () => {
	const [id] = careers.create({ name: "Forge 2026", weak: true });
	careers.edit(id as string, (state) => {
		state.history = [badYear(2025)];
	});
	const { user, next } = await openCareer(careers);
	const said = async () => {
		await next();
		const meeting = await dialog("Reunión con la directiva");
		const text = meeting.textContent ?? "";
		await user.click(button("Cerrar", within(meeting)));
		return text;
	};
	const start = await said();
	expect(start).not.toMatch(/Seguirás|despide/);
	const verdict = await said();
	expect(verdict).toMatch(
		/Objetivo no cumplido:.*La directiva te despide\.Has incumplido más de la mitad de los objetivos dos temporadas seguidas\./,
	);
	expect(verdict).not.toContain("Seguirás en el cargo.");
	expect(await region("Sin equipo")).toBeTruthy();
});

describe.each([
	["es-ES", "Tu trayectoria", "Clubes", "Club actual", "Tu reputación"],
	["en-US", "Your track record", "Clubs", "Current club", "Your reputation"],
])("Y4: the trajectory in %s", (locale, title, clubs, current, reputation) => {
	test("lists the clubs and the reputation with its parts", async () => {
		saved(() => {});
		const { user, sidebar } = await openCareer(careers, locale);
		await user.click(button(title, sidebar));
		expect(
			await screen.findByRole("heading", { level: 1, name: title }),
		).toBeTruthy();
		const rows = within(await region(clubs)).getAllByRole("row");
		expect(rows).toHaveLength(2);
		expect(within(rows[1] as HTMLElement).getByText(current)).toBeTruthy();
		const parts = within(await region(reputation));
		expect(parts.getAllByRole("term")).toHaveLength(3);
	});
});
