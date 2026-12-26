import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { careersCore } from "./careers-core";
import { asked, withHistory } from "./history-answers";
import { openCareer } from "./open-career";

// Carrera > Historial (plan 27, U1 to U3; #1723). The E2E plays a season.

afterEach(cleanup);
beforeEach(() => localStorage.clear());
const careers = careersCore();

async function openHistory(played = true) {
	careers.create({ name: "Forge 2026" });
	const career = await openCareer(careers);
	if (played) withHistory(career);
	await career.user.click(
		career.sidebar.getByRole("button", { name: "Historial" }),
	);
	await screen.findByRole("heading", { level: 1, name: "Historial" });
	return career;
}

const isChecked = (name: string) =>
	screen.getByRole<HTMLInputElement>("radio", { name }).checked;

test("U1: before anything ends, the year in play says what is to come", async () => {
	const { user } = await openHistory(false);
	expect(
		await screen.findByRole("heading", {
			level: 2,
			name: "Todavía no ha acabado ninguna competición de 2026",
		}),
	).toBeTruthy();
	expect(isChecked("2026")).toBe(true);
	expect(screen.getByText(/^Empieza el /)).toBeTruthy();
	await user.click(screen.getByRole("radio", { name: "Equipos ideales" }));
	expect(await screen.findByText(/saldrán cuando acabe la liga$/)).toBeTruthy();
});

test("U1 and U2: the last year won, by its last split, and each split opens", async () => {
	const { user } = await openHistory();
	const headline = await screen.findByRole("heading", { level: 2 });
	expect(headline.textContent).toMatch(/^Forgegana el Summer Split de la /);
	expect(isChecked("2026")).toBe(true);
	await user.click(screen.getByRole("radio", { name: "Winter Split, Shoal" }));
	expect(
		(await screen.findByRole("heading", { level: 2 })).textContent,
	).toMatch(/^Shoalgana el Winter Split/);
});

test("the final opens with its season, and coming back keeps the page", async () => {
	const { user, router, core } = await openHistory();
	await user.click(await screen.findByRole("button", { name: "Ver la final" }));
	expect(
		await screen.findByRole("heading", {
			level: 1,
			name: "Forge contra Shoal",
		}),
	).toBeTruthy();
	expect(screen.getByText(/ 2026, Playoffs, 20 jul$/)).toBeTruthy();
	expect(asked({ core }, "season.seriesSummary")).toEqual([
		{ series: "rift-league/final", season: 2026 },
	]);
	await user.click(screen.getByRole("button", { name: "Volver" }));
	await waitFor(() =>
		expect(router.state.location.pathname).toBe("/carrera/historial"),
	);
	expect(await screen.findByText(/^gana el Summer Split/)).toBeTruthy();
});

test("a year before the career has no score, and only who is known", async () => {
	const { user } = await openHistory();
	await user.click(
		await screen.findByRole("radio", {
			name: "2025, SK Telecom T1 gana Worlds",
		}),
	);
	expect(await screen.findByText("Datos de Leaguepedia")).toBeTruthy();
	expect(
		within(screen.getByRole("list", { name: "Campeones" })).getAllByRole(
			"listitem",
		),
	).toHaveLength(2);
	expect(screen.queryByRole("button", { name: "Ver la final" })).toBeNull();
});

test("U3: the wall lights up the titles of a club, and a cell opens its year", async () => {
	const { user } = await openHistory();
	await user.click(await screen.findByRole("radio", { name: "Palmarés" }));
	const club = await screen.findByRole("combobox", { name: "Club" });
	await waitFor(() => expect(club.textContent).toContain("Forge"));
	const counts = screen.getByRole("list", { name: "Títulos" });
	expect(within(counts).getByRole("listitem").textContent).toBe("1");
	await user.click(screen.getByRole("button", { name: / 2026\. / }));
	expect(await screen.findByText(/^gana el Summer Split/)).toBeTruthy();
	expect(isChecked("Por año")).toBe(true);
});

test("a club that is gone can be lit up too", async () => {
	const { user } = await openHistory();
	await user.click(await screen.findByRole("radio", { name: "Palmarés" }));
	const club = await screen.findByRole("combobox", { name: "Club" });
	await waitFor(() => expect(club.textContent).toContain("Forge"));
	await user.click(club);
	await user.click(
		await screen.findByRole("option", { name: "SK Telecom T1" }),
	);
	await waitFor(() => expect(club.textContent).toContain("SK Telecom T1"));
	expect(
		within(screen.getByRole("list", { name: "Títulos" })).getByRole("listitem"),
	).toBeTruthy();
});

test("the best five of a league, with what makes their score", async () => {
	const { user } = await openHistory();
	await user.click(
		await screen.findByRole("radio", { name: "Equipos ideales" }),
	);
	// The league of this year has not ended: it opens on the last one that did.
	const first = await screen.findByRole("list", {
		name: "Primer equipo ideal",
	});
	const people = within(first).getAllByRole("listitem");
	expect(people).toHaveLength(5);
	expect(people[2]?.textContent).toContain("2 veces el mejor");
	await user.hover(within(people[0] as HTMLElement).getByText("86,0"));
	expect((await screen.findByRole("tooltip")).textContent).toBe(
		"84,0 de nota media y 2,0 por el puesto de su equipo",
	);
});
