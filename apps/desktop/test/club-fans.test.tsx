import type { CareerClubFans } from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { currency } from "../src/renderer/settings/currency";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { withView } from "./with-view";

// Plan 30, U1 (#2018), with the real core and a fictional career: the place of
// the club by its fans, its arrow and its reasons in Finances, the preseason
// meeting, Inicio and the card of any club, in the picture and in words.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	currency.set("usd");
});

const careers = careersCore();
const LEAGUE = "rift-league";
type Moved = NonNullable<CareerClubFans["moved"]>;
type Change = Partial<Omit<CareerClubFans, "moved">> & {
	moved?: Partial<Moved>;
};

const fell: Moved = {
	previousPlace: 1,
	trend: "falls",
	change: { fans: -358_000, sponsorship: -700_000 },
	reasons: [
		{ key: "result", amount: -390_000, weight: 3 },
		{ key: "squad", amount: 80_000, weight: 1 },
		{ key: "rivals", amount: -50_000, weight: 1 },
		{ key: "balance", amount: 2_000, weight: 0 },
	],
	main: { key: "result", amount: -390_000, weight: 3 },
	placement: 8,
	titles: [],
	lostFinals: [],
	rivals: [{ team: "shoal", titles: [LEAGUE], lostFinals: ["msi"] }],
	squad: ["forge-mid", "forge-top"],
	asked: { now: "top4", before: "final" },
};

/** Opens a career in which the fans of every club moved so, or did not yet. */
async function open(change?: Change, locale = "es-ES") {
	careers.create({ name: "Forge" });
	const apis = careers.apis();
	withView(apis, "career.clubFans", (view) =>
		view && change
			? {
					...view,
					place: 3,
					share: 1234,
					...change,
					moved: { ...fell, ...change.moved },
				}
			: view,
	);
	return openCareer({ ...careers, apis: () => apis }, locale);
}
const plain = (element: Element | null) =>
	(element?.textContent ?? "").replace(/\s/g, " ").replace(/−/g, "-");
const named = (element: Element) =>
	(element.getAttribute("aria-label") ?? "")
		.replace(/\s/g, " ")
		.replace(/−/g, "-");

async function openFans(change?: Change, locale = "es-ES") {
	const opened = await open(change, locale);
	const es = locale === "es-ES";
	await opened.user.click(
		opened.sidebar.getByRole("button", { name: es ? "Finanzas" : "Finances" }),
	);
	await opened.user.click(
		await screen.findByRole("radio", { name: es ? "Afición" : "Fans" }),
	);
	return { ...opened, stand: await screen.findByTestId("stand") };
}

describe("Finances, «Afición»", () => {
	test("the picture is one image that says the place, the share and why", async () => {
		const { stand } = await openFans({});
		expect(named(stand)).toBe(
			"3.ª afición de la Liga Rift. Baja 2 puestos. 12,3 % de la afición de la Liga Rift, estimado por el juego. 8.º en la liga: -390.000 $. Jugadores queridos: +80.000 $. Lo que ganaron tus rivales: -50.000 $. Reparto de la liga: +2.000 $. Ingresos por afición: -358.000 $. Patrocinio: -700.000 $",
		);
		expect(stand.querySelectorAll("*").length).toBeLessThan(20);
		expect(screen.getByText("3.ª afición")).toBeTruthy();
		expect(screen.getByText("Los que se han ido")).toBeTruthy();
	});

	test("each reason has its picture, its weight and, in its tooltip, who is behind", async () => {
		await openFans({});
		const list = await screen.findByRole("list", { name: "Tu afición" });
		await waitFor(() =>
			expect(
				within(list).getAllByRole("img", { name: /\$/ }).map(named),
			).toEqual([
				"8.º en la liga. Peor de lo que esperaba tu afición: -390.000 $",
				"Jugadores queridos. Más populares que la media de la liga: +80.000 $. Kilnara y Emberjaw",
				"Lo que ganaron tus rivales. La afición de la liga es siempre la misma: -50.000 $. Shoal. Ganados: Liga Rift. Finales perdidas: MSI",
				"Afición y patrocinio: -1.058.000 $. 8.º en la liga: -390.000 $. Jugadores queridos: +80.000 $. Lo que ganaron tus rivales: -50.000 $. Reparto de la liga: +2.000 $. Ingresos por afición: -358.000 $. Patrocinio: -700.000 $",
			]),
		);
		expect(plain(list)).toContain("-1,06 M$");
	});

	test("a champion that grows: its titles and finals, and the new ones", async () => {
		await openFans({
			place: 1,
			moved: {
				trend: "grows",
				change: { fans: 400_000, sponsorship: 380_000 },
				placement: 1,
				titles: ["worlds", LEAGUE],
				lostFinals: ["msi"],
				rivals: [{ team: "shoal", titles: [], lostFinals: [LEAGUE] }],
				reasons: [
					{ key: "titles", amount: 430_000, weight: 3 },
					{ key: "result", amount: -30_000, weight: 1 },
					{ key: "rivals", amount: -25_000, weight: 1 },
				],
			},
		});
		const list = await screen.findByRole("list", { name: "Tu afición" });
		const [titles, result, rivals] = within(list)
			.getAllByRole("img", { name: /\$/ })
			.map(named);
		expect(titles).toBe(
			"2 títulos y 1 final. Un título atrae afición: +430.000 $. Ganados: Worlds y Liga Rift. Finales perdidas: MSI",
		);
		expect(result).toBe(
			"1.º en la liga. Ya tienes más afición de la que da un primer puesto: -30.000 $",
		);
		// No rival won anything: a lost final is told as one.
		expect(rivals).toBe(
			"Lo que ganaron tus rivales. La afición de la liga es siempre la misma: -25.000 $. Shoal. Finales perdidas: Liga Rift",
		);
		expect(screen.getByText("Nuevos este año")).toBeTruthy();
		expect(screen.getByText("Crece")).toBeTruthy();
	});

	test("the reasons shown add up to the change: the income tells the league balance", async () => {
		const reasons: Moved["reasons"] = [
			{ key: "result", amount: 585_000, weight: 3 },
			{ key: "titles", amount: 538_200, weight: 3 },
			{ key: "rivals", amount: -67_860, weight: 1 },
			{ key: "squad", amount: -17_550, weight: 0 },
			{ key: "balance", amount: -413_790, weight: 0 },
		];
		const { user } = await openFans({
			moved: { change: { fans: 624_000, sponsorship: 0 }, reasons },
		});
		const income = await screen.findByRole("img", {
			name: /^Afición y patrocinio/,
		});
		expect(named(income)).toContain("Reparto de la liga: -413.790 $");
		await user.hover(income);
		const told = plain(await screen.findByRole("tooltip"));
		for (const line of [
			"8.º en la liga+585.000 $",
			"Lo que ganaron tus rivales-67.860 $",
			"Jugadores poco conocidos-17.550 $",
			"Reparto de la liga-413.790 $",
			"Ingresos por afición+624.000 $",
		])
			expect(told).toContain(line);
	});

	test("in euros, the fans change as much everywhere", async () => {
		currency.set("eur");
		const { stand } = await openFans({
			moved: {
				change: { fans: -300_037, sponsorship: -600_053 },
				reasons: [{ key: "result", amount: -300_037, weight: 3 }],
			},
		});
		expect(named(stand)).toContain(
			"8.º en la liga: -265.519 €. Ingresos por afición: -265.519 €",
		);
	});

	test("the last club, with fewer fans than its place brings, did no better", async () => {
		await openFans({
			clubs: ["shoal", "forge", "a"].map((team) => ({ team, fans: 100 })),
			moved: {
				placement: 3,
				reasons: [{ key: "result", amount: 12_519, weight: 1 }],
			},
		});
		expect(
			named(await screen.findByRole("img", { name: /^3\.º en la liga/ })),
		).toBe(
			"3.º en la liga. Ya tienes menos afición de la que da un último puesto: +12.519 $",
		);
	});

	test("a club that only lost a final is told no title", async () => {
		await openFans({
			moved: {
				titles: [],
				lostFinals: ["msi"],
				reasons: [{ key: "titles", amount: 97_500, weight: 1 }],
			},
		});
		expect(named(await screen.findByRole("img", { name: /^1 final/ }))).toBe(
			"1 final. Llegar a una final también atrae afición: +97.500 $. Finales perdidas: MSI",
		);
	});

	test("the first year has no arrow nor reasons: it says when it will move", async () => {
		const { stand } = await openFans();
		expect(named(stand)).toMatch(/^1\.ª afición de la Liga Rift\. [\d,]+ % de/);
		expect(
			screen.getByText(/^En la próxima pretemporada, tu puesto en la liga/),
		).toBeTruthy();
		expect(screen.queryByText("Nuevos este año")).toBeNull();
	});

	test("the crests name their clubs, from the first", async () => {
		await openFans({});
		const clubs = screen.getByRole("list", {
			name: "Clubes de la Liga Rift por su afición",
		});
		const names = within(clubs).getAllByRole("listitem");
		expect(names.length).toBeGreaterThan(3);
		expect(named(names[0]?.firstElementChild as Element)).toBe("Forge");
	});

	test("in English", async () => {
		const { stand } = await openFans({}, "en-US");
		expect(named(stand)).toMatch(
			/^3rd in fans in the Rift League\. Down 2 places\. 12\.3% of the fans/,
		);
		expect(screen.getByText("3rd in fans")).toBeTruthy();
	});

	test("the money keeps its flow, now with what changed this year", async () => {
		const { user, sidebar } = await open({});
		await user.click(sidebar.getByRole("button", { name: "Finanzas" }));
		const list = await screen.findByRole("list", { name: "Entra este año" });
		await waitFor(() => expect(plain(list)).toContain("-0,36 M$"));
		const fans = within(list).getByRole("img", { name: /^Afición/ });
		expect(named(fans)).toContain("Este año -358.000 $");
	});
});

describe("on Inicio", () => {
	const alert = () => screen.queryByRole("button", { name: /afición de la/ });

	test("one line when the place changed, which opens the fans", async () => {
		const { user, core } = await open({});
		await screen.findByRole("button", { name: /afición de la/ });
		expect(
			core.query.mock.calls.filter(([q]) => q.kind === "career.clubFans"),
		).toHaveLength(1);
		await screen.findByText("Bajáis a la 3.ª afición de la Liga Rift");
		expect(plain(alert())).toContain("8.º en la liga");
		await user.click(alert() as Element);
		expect(await screen.findByTestId("stand")).toBeTruthy();
	});

	test("up, it says so", async () => {
		await open({ place: 1, moved: { previousPlace: 2 } });
		expect(
			await screen.findByText("Ya sois la 1.ª afición de la Liga Rift"),
		).toBeTruthy();
	});

	test("without a reason that goes with the place, it only says the place", async () => {
		await open({ moved: { main: null } });
		await screen.findByText("Bajáis a la 3.ª afición de la Liga Rift");
		expect(plain(alert())).not.toContain("en la liga");
	});

	test.each([
		["the place is the same", { place: 1 }],
		["the season is being played", { preseason: false }],
	])("nothing when %s", async (_case, change) => {
		const { sidebar } = await open(change);
		await sidebar.findByRole("button", { name: "Finanzas" });
		await screen.findByRole("region", { name: "Finanzas" });
		expect(alert()).toBeNull();
	});
});

describe("in the preseason meeting", () => {
	const meeting = async (change?: Change) => {
		const { user, sidebar } = await open(change);
		await user.click(sidebar.getByRole("button", { name: "Continuar" }));
		return within(
			await within(
				await screen.findByRole("dialog", { name: "Reunión con la directiva" }),
			).findByRole("region", { name: "Tu afición" }),
		);
	};

	test("from which place to which, the main reason and what the board asks for", async () => {
		const band = await meeting({});
		expect(band.getByText("De 1.ª a 3.ª afición de la Liga Rift")).toBeTruthy();
		expect(
			band.getByText("8.º en la liga. Peor de lo que esperaba tu afición."),
		).toBeTruthy();
		expect(
			named(band.getByRole("img", { name: /La directiva y tu puesto/ })),
		).toContain(
			"En cada split ahora pide acabar entre los cuatro primeros. Antes, llegar a la final",
		);
	});

	test("without a reason that goes with the place, only the move", async () => {
		const band = await meeting({ moved: { main: null } });
		expect(band.getByText("De 1.ª a 3.ª afición de la Liga Rift")).toBeTruthy();
		expect(band.queryByText(/en la liga/)).toBeNull();
	});

	test.each([
		["fail", { ok: false, error: { code: "internal-error", params: {} } }],
		["are of no club", { ok: true, view: null }],
	])("no empty band when the fans %s", async (_case, answer) => {
		careers.create({ name: "Forge" });
		const apis = careers.apis();
		const query = apis.core.query.getMockImplementation();
		apis.core.query.mockImplementation(async (request) =>
			request.kind === "career.clubFans"
				? (answer as never)
				: (query?.(request) as never),
		);
		const { user, sidebar } = await openCareer({
			...careers,
			apis: () => apis,
		});
		await user.click(sidebar.getByRole("button", { name: "Continuar" }));
		const dialog = await screen.findByRole("dialog", {
			name: "Reunión con la directiva",
		});
		await waitFor(() =>
			expect(
				[...dialog.querySelectorAll('[class*="h-[92px]"]')].map(
					(band) => band.querySelector('[role="alert"]') !== null,
				),
			).toEqual(answer.ok ? [] : [true]),
		);
	});

	test("the first year, only the place", async () => {
		const band = await meeting();
		expect(band.getByText("1.ª afición de la Liga Rift")).toBeTruthy();
		expect(
			band.getByText(
				"Se moverá en la próxima pretemporada, según cómo acabes.",
			),
		).toBeTruthy();
	});
});

describe("the card of another club", () => {
	const line = async (change?: Change) => {
		const { router } = await open(change);
		await router.navigate({
			to: "/carrera/equipo/$team",
			params: { team: "shoal" },
			search: true,
		});
		return screen.findByRole("img", { name: /ª afición de la Liga Rift/ });
	};

	test("says its prestige, not its seed, and speaks of that club", async () => {
		const shoal = await line({});
		expect(plain(shoal)).toContain("3.ª afición de la Liga Rift");
		expect(named(shoal)).toContain("8.º en la liga: -390.000 $");
		expect(named(shoal)).toContain("Lo que ganaron sus rivales: -50.000 $");
		expect(screen.queryByText(/sembrado/)).toBeNull();
	});

	test("the first year, its fans will move by how it finishes", async () => {
		expect(named(await line())).toMatch(
			/Se moverá en la próxima pretemporada, según cómo acabe\.$/,
		);
	});
});
