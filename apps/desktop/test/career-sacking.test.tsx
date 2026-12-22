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

	test("C6: Continuar does not stop at them; declining one keeps the club", async () => {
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
		expect(
			sidebar
				.getByRole("button", { name: "Continuar" })
				.getAttribute("aria-describedby"),
		).toBeNull();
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
