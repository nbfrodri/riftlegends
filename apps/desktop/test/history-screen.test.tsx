import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { careersCore } from "./careers-core";
import { asked, withHistory, YEARS } from "./history-answers";
import { openCareer } from "./open-career";
import { withView } from "./with-view";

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

test("the final of a closed season is told by its own year and competition", async () => {
	const career = await openHistory();
	const { core, router } = career;
	const played = YEARS[2026];
	const [winter, summer] = played?.splits ?? [];
	if (!played || !winter || !summer) throw new Error("no splits");
	// 2028 has a 29th of February, and the year in play has not.
	withView(career, "career.history", (view, params) =>
		"year" in params && params.year === 2028
			? {
					...played,
					splits: [
						{ ...winter, tournament: "worlds", competition: "worlds" },
						summer,
					],
				}
			: view,
	);
	const query = core.query.getMockImplementation();
	core.query.mockImplementation(async (request) =>
		request.kind === "season.seriesSummary"
			? ({
					ok: true,
					view: { mvp: null, lanes: [{ game: 1, lines: [] }] },
				} as never)
			: (query?.(request) as never),
	);
	await router.navigate({
		to: "/carrera/serie/$series",
		params: { series: "rift-league/final" },
		search: { season: 2028 },
	});
	expect(
		await screen.findByText("Liga Rift 2028, Playoffs, 19 jul"),
	).toBeTruthy();
	await waitFor(() =>
		expect(asked({ core }, "season.matchView")).toEqual([
			{ series: "rift-league/final", season: 2028, game: 1 },
		]),
	);
});

test("the first season opens on itself, not on the last real year", async () => {
	careers.create({ name: "Forge 2026" });
	const career = await openCareer(careers);
	withHistory(career);
	withView(
		career,
		"career.titles",
		(view) =>
			view && { ...view, season: 2026, titles: view.titles.slice(0, 1) },
	);
	await career.user.click(
		career.sidebar.getByRole("button", { name: "Historial" }),
	);
	await screen.findByRole("radio", { name: "2026" });
	expect(isChecked("2026")).toBe(true);
});

test("what has started is in play, and the rest says when it starts", async () => {
	const career = await openHistory();
	withView(
		career,
		"career.history",
		(view) =>
			view && {
				...view,
				inPlay: view.inPlay.map((one) =>
					one.event === "league" ? { ...one, startDay: -400 } : one,
				),
			},
	);
	await career.user.click(await screen.findByRole("radio", { name: "2027" }));
	expect(await screen.findByText("En juego")).toBeTruthy();
	expect(screen.getAllByText(/^Empieza el /)).toHaveLength(1);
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

async function openClub(played = true) {
	const career = await openHistory(played);
	await career.router.navigate({
		to: "/carrera/equipo/$team",
		params: { team: "forge" },
	});
	await career.user.click(
		await screen.findByRole("radio", { name: "Historial" }),
	);
	return career;
}

test("a club year by year: its last year played, and any other from the list", async () => {
	const { user } = await openClub();
	expect(
		await screen.findByRole("heading", { level: 2, name: "2026" }),
	).toBeTruthy();
	const chart = screen.getByRole("radiogroup", { name: "Año a año" });
	expect(within(chart).getAllByRole("radio")).toHaveLength(2);
	const best = screen.getByRole("radiogroup", { name: "Sus mejores equipos" });
	expect(
		within(best).getByRole<HTMLInputElement>("radio", {
			name: /^2026\. 1\.º de la /,
		}).checked,
	).toBe(true);
	expect(screen.getByRole("list", { name: "Títulos" }).textContent).toBe("1");
	await user.click(within(chart).getByRole("radio", { name: "2027" }));
	expect(
		await screen.findByRole("heading", { level: 2, name: "2027" }),
	).toBeTruthy();
	expect(screen.getByText("Sin títulos ni finales")).toBeTruthy();
});

test("a club in its first season has nothing to list yet", async () => {
	await openClub(false);
	expect(
		await screen.findByRole("heading", { level: 2, name: "2026" }),
	).toBeTruthy();
	expect(screen.getByText("Sin títulos")).toBeTruthy();
	expect(
		screen.getByText("Todavía no ha acabado ningún año en tu carrera."),
	).toBeTruthy();
});

async function openLife(played = true) {
	const career = await openHistory(played);
	await career.router.navigate({
		to: "/carrera/equipo/$team",
		params: { team: "forge" },
	});
	const roster = await screen.findByRole("table", { name: "Plantilla" });
	const [, player] = await within(roster).findAllByRole("row");
	player?.focus();
	await career.user.keyboard("{Enter}");
	const card = within(await screen.findByRole("dialog"));
	await career.user.click(await card.findByRole("radio", { name: "Carrera" }));
	return { ...career, card };
}

test("the life of a player: what he won each year, and who with", async () => {
	const { user, card } = await openLife();
	const years = await card.findByRole("radiogroup", { name: "Año a año" });
	expect(within(years).getAllByRole("radio")).toHaveLength(5);
	expect(
		within(years).getByRole<HTMLInputElement>("radio", { name: /^2026\. / })
			.checked,
	).toBe(true);
	const team = card.getByRole("list", { name: "Equipo de 2026" });
	expect(within(team).getAllByRole("listitem")).toHaveLength(6);
	expect(card.getByText("40 partidas, nota media 82")).toBeTruthy();
	expect(card.getByText("75 %")).toBeTruthy();
	expect(card.getByText("5,0")).toBeTruthy();
	await user.click(within(years).getByRole("radio", { name: /^2025\. / }));
	expect(card.getByRole("heading", { level: 3, name: "2025" })).toBeTruthy();
	expect(card.queryByRole("list", { name: "Equipo de 2025" })).toBeNull();
	expect(card.getByText("SK Telecom T1", { selector: "b" })).toBeTruthy();
});

test("a player in his first season has no titles yet", async () => {
	const { card } = await openLife(false);
	expect(await card.findByText("Sin títulos todavía")).toBeTruthy();
	expect(card.getByRole("heading", { level: 3, name: "2026" })).toBeTruthy();
});

test("U5: a trophy of the user's track record opens it in the history", async () => {
	careers.create({ name: "Forge 2026" });
	const career = await openCareer(careers);
	withHistory(career);
	withView(
		career,
		"career.trajectory",
		(view) =>
			view && {
				...view,
				stints: view.stints.map((stint) => ({
					...stint,
					trophies: ["rift-league"],
				})),
			},
	);
	await career.user.click(
		career.sidebar.getByRole("button", { name: "Tu trayectoria" }),
	);
	const row = await screen.findByRole("row", { name: /^2026 / });
	await career.user.click(within(row).getByRole("button", { name: /Rift/ }));
	expect(career.router.state.location.pathname).toBe("/carrera/historial");
	expect(await screen.findByText(/^gana el Summer Split/)).toBeTruthy();
});
