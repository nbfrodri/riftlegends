import {
	type MarketOverview,
	type MarketPlayers,
	type MoneyRange,
	type QueryViews,
	STAFF_ATTRIBUTES,
	staffMember,
} from "@rift-legends/contracts";
import { act, cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { currency } from "../src/renderer/settings/currency";
import type { CoreFact } from "../src/shared/bridge";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { withFinances } from "./with-finances";
import { withViews } from "./with-views";

// The Market of a career (plan 17 market, E1, E2, J1 to J3; plan 30, U6 and U7;
// #1677, #1884), with the real core and a fictional career of four clubs.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	currency.set("usd");
	setViewportHeight(720);
});

const careers = careersCore();

const STAFF_NAMES: Record<string, string> = { ana: "Ana", cy: "Cy" };
const person = (id: string, role: "headCoach" | "analyst", team = "forge") =>
	staffMember.parse({
		id,
		team,
		name: STAFF_NAMES[id] ?? id,
		knownRole: { role },
		attributes: Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, 60])),
		nationality: "ES",
		languages: ["es"],
	});

const plain = (text: string | null | undefined) =>
	(text ?? "").replace(/\u00a0|\u202f/g, " ");

type Row = MarketPlayers[number];
interface Setup {
	locale?: string;
	overview?: (view: MarketOverview) => MarketOverview | null;
	/** What the market says of some players, by id. */
	players?: Record<string, Partial<Row>>;
	/** Head coaches of the other clubs and what each is worth. */
	coaches?: Record<string, MoneyRange>;
	/** Ids that the content has without a club. */
	free?: readonly string[];
	wagesLeft?: number;
	/** What is left of the league's cap, for a club in a league with one. */
	leagueLeft?: number;
	appraisal?: QueryViews["market.appraisal"];
}

async function open({
	locale = "es-ES",
	overview = (view) => view,
	players = {},
	free = [],
	coaches = {},
	wagesLeft,
	leagueLeft,
	appraisal,
}: Setup = {}) {
	careers.create({
		name: "Forge",
		staff: [
			person("ana", "headCoach"),
			person("cy", "analyst"),
			...["shoal", "breakwater", "sunspoke"].flatMap((team) =>
				team in coaches ? [person(team, "headCoach", team)] : [],
			),
		],
	});
	const apis = careers.apis();
	if (wagesLeft !== undefined || leagueLeft !== undefined)
		withFinances(apis, (view) => ({
			...view,
			leagueCap:
				leagueLeft === undefined
					? null
					: { value: view.wageCap.value, estimated: true, left: leagueLeft },
			left: { ...view.left, wages: wagesLeft ?? view.left.wages },
		}));
	const listeners = new Set<(facts: readonly CoreFact[]) => void>();
	const { subscribe } = apis.core;
	apis.core.subscribe = (listener) => {
		listeners.add(listener);
		return subscribe(listener);
	};
	withViews(apis, {
		"market.overview": (view) => view && overview(view),
		"market.players": (rows) =>
			rows.map((row) => ({ ...row, ...players[row.player] })),
		"market.staff": (rows) =>
			rows.map((row) => ({ ...row, value: coaches[row.staff] ?? row.value })),
		"market.appraisal": (view) => appraisal ?? view,
		"content.database": (view) => ({
			...view,
			// The fictional clubs do not say their league.
			teams: view.teams.map((team) => ({ ...team, league: "LCK" })),
			players: view.players.map((player) =>
				free.includes(player.id) ? { ...player, team: null } : player,
			),
		}),
	});
	const opened = await openCareer({ ...careers, apis: () => apis }, locale);
	const es = locale === "es-ES";
	await opened.user.click(
		opened.sidebar.getByRole("button", { name: es ? "Mercado" : "Market" }),
	);
	await screen.findByRole("table");
	/** As if a command of another screen had told it. */
	const tell = (type: string) =>
		act(async () => {
			for (const listener of listeners) listener([{ type, position: 0 }]);
		});
	return { ...opened, tell };
}

const header = (name = "Ventana y límites") =>
	screen.getByRole("region", { name });
const rowOf = (handle: string) =>
	within(screen.getByRole("table"))
		.getAllByText(handle, { selector: "td *" })[0]
		?.closest("tr") as HTMLTableRowElement;
const headers = () =>
	screen.getAllByRole("columnheader").map(({ textContent }) => textContent);
const cell = (handle: string, column: string) => {
	const value = rowOf(handle).cells[headers().indexOf(column)];
	if (!value) throw new Error(`no ${column}`);
	return value;
};
const handles = () =>
	[...screen.getByRole("table").querySelectorAll("tbody tr")].flatMap((row) =>
		row.getAttribute("aria-hidden")
			? []
			: [row.querySelector("[data-cell-text]")?.textContent],
	);
const filters = () =>
	within(screen.getByRole("complementary", { name: "Filtros" }));
const range = (min: number, max: number) => ({ value: { min, max } });
const until = (untilSeason: number): Partial<Row> => ({
	contract: { salary: 100_000, untilSeason, buyout: null, estimated: [] },
});

describe("the header (E1, E2)", () => {
	test("tells the window, both limits, the squad and the imports", async () => {
		await open({
			overview: (view) => ({
				...view,
				window: { status: "open", closes: 200 },
				limits: {
					...view.limits,
					roster: { players: 7, min: 5, max: 20 },
				},
				imports: { starters: 1, max: 2 },
			}),
		});
		const text = plain(header().textContent);
		expect(text).toContain("Abierto");
		expect(text).toContain("hasta el 20 de julio");
		expect(text).toMatch(/\d,\d\d M\$ ?para fichar/);
		expect(text).toMatch(/\d,\d\d M\$ ?para sueldos/);
		expect(text).toContain("7 jugadores");
		expect(text).toContain("1 de 2 importados");
	});

	test("says that it closes on going on when the next day is after it", async () => {
		const closes = (day: number): Setup => ({
			overview: (view) => ({
				...view,
				window: { status: "open", closes: day },
			}),
		});
		await open(closes(-1));
		expect(plain(header().textContent)).toContain("cierra al continuar");
		expect(plain(header().textContent)).not.toContain("hasta el");
		cleanup();
		await open({ locale: "en-US", ...closes(-1) });
		expect(header("Window and limits").textContent).toContain(
			"closes when you continue",
		);
	});

	test("closed: says when it opens, or only that it is closed", async () => {
		await open({
			overview: (view) => ({
				...view,
				window: { status: "closed", opens: 63 },
			}),
		});
		expect(plain(header().textContent)).toContain("CerradoAbre el 5 de marzo");
		cleanup();
		await open({
			overview: (view) => ({
				...view,
				window: { status: "closed", opens: null },
			}),
		});
		expect(plain(header().textContent)).toContain("Cerrado");
		expect(plain(header().textContent)).not.toContain("Abre");
	});

	test("says that it opens on going on when the next day is after it", async () => {
		const opens = (day: number): Setup => ({
			overview: (view) => ({
				...view,
				window: { status: "closed", opens: day },
			}),
		});
		await open(opens(-1));
		expect(plain(header().textContent)).toContain("CerradoAbre al continuar");
		cleanup();
		await open({ locale: "en-US", ...opens(-1) });
		expect(header("Window and limits").textContent).toContain(
			"Opens when you continue",
		);
	});

	test("an international locks the roster, whatever the window", async () => {
		await open({
			overview: (view) => ({
				...view,
				window: { status: "open", closes: 200 },
				lockedBy: "msi" as never,
			}),
		});
		expect(plain(header().textContent)).toContain(
			"Plantilla fijahasta que acabes el MSI",
		);
		expect(plain(header().textContent)).not.toContain("Abierto");
	});

	test("green is money to use: the transfers' only with the market open", async () => {
		const window = (status: "open" | "closed"): Setup => ({
			overview: (view) => ({
				...view,
				window:
					status === "open" ? { status, closes: 200 } : { status, opens: 200 },
			}),
		});
		const green = (what: string) =>
			within(header())
				.getByText(what)
				.closest("p")
				?.querySelector(".text-good") != null;
		await open(window("closed"));
		expect(green("para fichar")).toBe(false);
		expect(green("para sueldos")).toBe(true);
		cleanup();
		await open(window("open"));
		expect(green("para fichar")).toBe(true);
	});

	test("imports over the limit are in red", async () => {
		const imports = (starters: number): Setup => ({
			overview: (view) => ({ ...view, imports: { starters, max: 2 } }),
		});
		await open(imports(3));
		expect(screen.getByText("3 de 2 importados").className).toContain(
			"text-bad",
		);
		cleanup();
		await open(imports(2));
		expect(screen.getByText("2 de 2 importados").className).not.toContain(
			"text-bad",
		);
	});

	test("the wages left are the league's when its cap leaves less", async () => {
		await open({ wagesLeft: 900_000, leagueLeft: 120_000 });
		expect(plain(header().textContent)).toMatch(/0,12 M\$ ?para sueldos/);
	});

	test("over the wage cap it says so and by how much (E2)", async () => {
		await open({ wagesLeft: -420_000 });
		expect(plain(header().textContent)).toContain(
			"0,42 M$ por encima del tope de sueldos",
		);
	});

	test("says how many players are missing for the minimum", async () => {
		await open({
			overview: (view) => ({
				...view,
				limits: { ...view.limits, roster: { players: 3, min: 5, max: 20 } },
			}),
		});
		expect(plain(header().textContent)).toContain("3 jugadores, faltan 2");
	});

	test("a user without a club has no header, and the list stays", async () => {
		await open({ overview: () => null });
		expect(screen.queryByRole("region", { name: "Ventana y límites" })).toBe(
			null,
		);
		expect(rowOf("Kilnara")).toBeTruthy();
	});
});

describe("the table (J1, U7)", () => {
	test("has the value and the contract, and no column of nationality", async () => {
		await open({
			players: {
				"forge-mid": { ...range(1_600_000, 2_100_000), ...until(2027) },
			},
		});
		expect(headers()).toEqual([
			"Jugador",
			"Edad",
			"Posición",
			"Equipo",
			"Liga",
			"Nivel",
			"Valor",
			"Contrato",
		]);
		const value = plain(cell("Kilnara", "Valor").textContent);
		expect(value).toContain("1,6–2,1 M$");
		expect(value).toContain("entre 1,6 y 2,1 millones de dólares");
		expect(cell("Kilnara", "Contrato").textContent).toBe("2027");
	});

	test("a contract that ends this season says so", async () => {
		await open({ players: { "forge-mid": until(2026) } });
		expect(cell("Kilnara", "Contrato").textContent).toBe(
			"2026, acaba este año",
		);
	});

	test("someone free is «Libre», with a value and no contract", async () => {
		await open({
			free: ["shoal-mid"],
			players: {
				"shoal-mid": { status: "free", contract: null, ...range(9e5, 1.2e6) },
			},
		});
		expect(cell("Tidewren", "Equipo").textContent).toBe("Libre");
		expect(cell("Tidewren", "Contrato").textContent).toBe("");
		expect(plain(cell("Tidewren", "Valor").textContent)).toContain(
			"0,9–1,2 M$",
		);
	});

	test("says who is for sale", async () => {
		await open({ players: { "shoal-mid": { status: "listed" } } });
		expect(cell("Tidewren", "Equipo").textContent).toContain("En venta");
	});

	test("the search does not look in the value", async () => {
		const { user } = await open({
			players: { "forge-mid": range(610_000, 830_000) },
		});
		await user.type(screen.getByRole("searchbox"), "720000");
		expect(
			screen.getByText("Ningún jugador coincide con el filtro."),
		).toBeTruthy();
	});

	test("the country of the flag is told once", async () => {
		await open();
		for (const flag of within(rowOf("Kilnara")).queryAllByRole("img"))
			expect(flag.parentElement?.parentElement?.dataset.tooltip).toBe(
				undefined,
			);
	});

	test("sorts by the centre of the range, the dearest first", async () => {
		const { user } = await open({
			players: {
				"forge-mid": range(6_000_000, 9_000_000),
				"shoal-mid": range(7_000_000, 7_600_000),
			},
		});
		await user.click(screen.getByRole("button", { name: "Valor" }));
		expect(handles().slice(0, 2)).toEqual(["Kilnara", "Tidewren"]);
	});

	test("in euros the ranges and the limits follow", async () => {
		currency.set("eur");
		await open({ players: { "forge-mid": range(1_600_000, 2_100_000) } });
		const value = plain(cell("Kilnara", "Valor").textContent);
		expect(value).toContain("1,4–1,9 M€");
		expect(value).toContain("entre 1,4 y 1,9 millones de euros");
		expect(plain(header().textContent)).toMatch(/M€ ?para fichar/);
	});
});

describe("the filters (J2, J3)", () => {
	const press = (name: string) => filters().getByRole("button", { name });

	test("the shortcuts alone say who is free and who is for sale", async () => {
		const { user } = await open({
			free: ["shoal-mid"],
			players: {
				"shoal-mid": { status: "free", contract: null },
				"shoal-top": { status: "listed" },
			},
		});
		const all = handles();
		expect(filters().queryByRole("group", { name: "Estado" })).toBeNull();
		expect(filters().queryByText("Con club")).toBeNull();

		await user.click(press("Libres"));
		expect(handles()).toEqual(["Tidewren"]);
		// Nobody is both: one takes the place of the other.
		await user.click(press("En venta"));
		expect(press("Libres").getAttribute("aria-pressed")).toBe("false");
		expect(handles()).toEqual(["Brinejack"]);
		await user.click(press("Mid"));
		expect(
			screen.getByText("Ningún jugador coincide con el filtro."),
		).toBeTruthy();
		await user.click(press("Mid"));
		await user.click(
			screen.getByRole("button", { name: "Quitar filtro Estado: En venta" }),
		);
		expect(handles()).toEqual(all);

		await user.click(press("Libres"));
		await user.click(press("Limpiar filtros"));
		expect(press("Libres").getAttribute("aria-pressed")).toBe("false");
		expect(handles()).toEqual(all);
	});

	test("narrow by the end of the contract and the value", async () => {
		const { user } = await open({ players: { "forge-mid": until(2031) } });
		const ends = within(
			filters().getByRole("group", { name: "Fin de contrato" }),
		);
		await user.click(ends.getByRole("button", { name: "2031" }));
		expect(handles()).toEqual(["Kilnara"]);
		expect(filters().getByRole("group", { name: "Valor" })).toBeTruthy();
	});

	test("the value goes up to a round figure, told alike in its chip", async () => {
		currency.set("eur");
		const cheap = Object.fromEntries(
			["forge", "shoal", "breakwater", "sunspoke"].flatMap((team) =>
				["top", "jungle", "mid", "bot", "support"].map((role) => [
					`${team}-${role}`,
					range(100_000, 730_000),
				]),
			),
		);
		const { user } = await open({ players: cheap });
		const most = filters().getByRole("slider", { name: "Valor máximo" });
		expect(most.getAttribute("max")).toBe("800000");
		act(() => filters().getByRole("slider", { name: "Valor mínimo" }).focus());
		await user.keyboard("{ArrowRight}");
		expect(
			plain(filters().getByRole("group", { name: "Valor" }).textContent),
		).toContain("0,09 M€");
		expect(
			screen
				.getAllByRole("button", { name: /^Quitar filtro/ })
				.map((chip) => plain(chip.getAttribute("aria-label"))),
		).toEqual(["Quitar filtro Valor: desde 0,09 M€"]);
	});

	test("with nobody left it says so, and clearing brings all back", async () => {
		const { user } = await open();
		const all = handles().length;
		await user.click(filters().getByRole("button", { name: "Libres" }));
		await user.click(
			filters().getByRole("button", { name: "Fin de contrato" }),
		);
		expect(
			screen.getByText("Ningún jugador coincide con el filtro."),
		).toBeTruthy();
		await user.click(
			filters().getByRole("button", { name: "Limpiar filtros" }),
		);
		expect(handles()).toHaveLength(all);
	});

	test("filters, order, search and row stay on closing the card", async () => {
		const { user } = await open();
		await user.click(filters().getByRole("button", { name: "Mid" }));
		await user.click(screen.getByRole("button", { name: "Valor" }));
		await user.type(screen.getByRole("searchbox"), "tid");
		const before = handles();
		const row = rowOf("Tidewren");
		await user.click(row);
		await user.keyboard("{Escape}");
		expect(handles()).toEqual(before);
		expect(document.activeElement).toBe(row);
		expect(
			screen.getByRole("columnheader", { name: "Valor" }).ariaSort ??
				screen
					.getByRole("columnheader", { name: "Valor" })
					.getAttribute("aria-sort"),
		).toBe("descending");
	});

	test("a deal changes the row where it is", async () => {
		const free: string[] = [];
		const { tell } = await open({ free });
		const before = handles();
		const row = rowOf("Tidewren");
		row.focus();
		free.push("shoal-mid");
		await tell("market.transferred");
		await within(row).findByText("Libre");
		expect(rowOf("Tidewren")).toBe(row);
		expect(document.activeElement).toBe(row);
		expect(handles()).toEqual(before);
	});
});

describe("the value in the cards (U6)", () => {
	const card = () => within(screen.getByRole("dialog"));

	test("a player's says the range, who estimates it and why", async () => {
		const { user } = await open({
			players: { "forge-mid": range(1_200_000, 1_600_000) },
		});
		await user.click(rowOf("Kilnara"));
		const figure = await card().findByRole("img", {
			name: /^Valor: entre 1,2 y 1,6 millones de dólares\. Lo estima Cy\. /,
		});
		expect(plain(figure.textContent)).toBe("1,2–1,6 M$");
		expect(figure.getAttribute("aria-label")).toMatch(/Nivel alto: suma mucho/);
		expect(figure.getAttribute("aria-label")).not.toMatch(/[+−]|\$/);
	});

	test("what raises it is green and what lowers it, red", async () => {
		const { user } = await open({
			appraisal: {
				by: null,
				reasons: [
					{ part: "level", effect: "up", weight: 3 },
					{ part: "league", effect: "down", weight: 2 },
				],
			},
		});
		await user.click(rowOf("Kilnara"));
		await user.hover(await card().findByRole("img", { name: /^Valor: / }));
		const reasons = await screen.findByRole("tooltip");
		const bars = (reason: string) =>
			[
				...(within(reasons).getByText(reason).nextElementSibling?.children ??
					[]),
			].map(({ className }) => className.match(/bg-\w+/)?.[0]);
		expect(bars("Nivel alto")).toEqual(["bg-good", "bg-good", "bg-good"]);
		expect(bars("Liga que paga poco")).toEqual([
			"bg-bad",
			"bg-bad",
			"bg-surface",
		]);
	});

	test.each([
		["es-ES", "Valor", ["Títulos recientes", "Premios recientes"]],
		["en-US", "Value", ["Recent titles", "Recent awards"]],
	])(
		"%s: recent titles and awards are in the breakdown (#2020)",
		async (locale, value, words) => {
			const { user } = await open({
				locale,
				appraisal: {
					by: null,
					reasons: [
						{ part: "titles", effect: "up", weight: 2 },
						{ part: "awards", effect: "up", weight: 1 },
					],
				},
			});
			await user.click(rowOf("Kilnara"));
			await user.hover(
				await card().findByRole("img", { name: new RegExp(`^${value}: `) }),
			);
			const reasons = await screen.findByRole("tooltip");
			for (const word of words) within(reasons).getByText(word);
		},
	);

	/** Each row of the ranking as it is read. */
	const ranking = async () =>
		within(
			await card().findByRole("list", {
				name: "Su valor entre los Mid de su liga",
			}),
		)
			.getAllByRole("listitem")
			.map((item) =>
				plain(
					[
						item.textContent,
						item
							.querySelector('[role="img"][aria-label^="Valor"]')
							?.getAttribute("aria-label"),
					].join(" "),
				),
			);
	const four = {
		"forge-mid": range(1_200_000, 1_600_000),
		"shoal-mid": range(5_000_000, 6_000_000),
		"breakwater-mid": range(300_000, 400_000),
		"sunspoke-mid": range(200_000, 300_000),
	};

	test("shows him between the next one above and the next one below", async () => {
		const { user } = await open({ players: four });
		await user.click(rowOf("Kilnara"));
		const rows = await ranking();
		expect(rows).toEqual([
			expect.stringMatching(/^1\.º.*Tidewren.*entre 5 y 6 millones/),
			expect.stringMatching(/^2\.º.*Kilnara.*entre 1,2 y 1,6 millones/),
			expect.stringMatching(/^3\.º.*Quaybo.*entre 0,3 y 0,4 millones/),
		]);
		expect(rows[1]).not.toContain("estimado");
	});

	test.each([
		["Tidewren", ["Tidewren", "Kilnara", "Quaybo"]],
		["Dayra", ["Kilnara", "Quaybo", "Dayra"]],
	])("%s is at an end: the three of it", async (handle, names) => {
		const { user } = await open({ players: four });
		await user.click(rowOf(handle));
		expect(await ranking()).toEqual(
			names.map((name) => expect.stringContaining(name)),
		);
	});

	test("his place is an estimate when another range touches his", async () => {
		const { user } = await open({
			players: {
				"forge-mid": range(1_200_000, 1_600_000),
				"shoal-mid": range(1_500_000, 1_900_000),
			},
		});
		await user.click(rowOf("Kilnara"));
		const own = (await ranking()).find((row) => row.includes("Kilnara"));
		expect(own).toContain("(estimado)");
		const [why] = card().getAllByText(/^\d\.º/);
		expect(why?.getAttribute("aria-description")).toBe(
			"Su rango se cruza con el de otro, así que el puesto es aproximado",
		);
	});

	test("ranges that only touch once in euros also make it an estimate", async () => {
		currency.set("eur");
		const { user } = await open({
			players: {
				// 0,54 M€ is the top of one and the bottom of the other.
				"forge-mid": range(400_000, 610_000),
				"shoal-mid": range(620_000, 900_000),
			},
		});
		await user.click(rowOf("Kilnara"));
		const own = (await ranking()).find((row) => row.includes("Kilnara"));
		expect(own).toContain("(estimado)");
	});

	test("compared, each one has his own value", async () => {
		const { user } = await open({ players: four });
		await user.click(rowOf("Kilnara"));
		await user.click(card().getByRole("combobox", { name: "Comparar con" }));
		await user.click(
			(
				await screen.findAllByRole("option", { name: /^Tidewren/ })
			)[0] as Element,
		);
		expect(
			await card().findAllByRole("img", { name: /^Valor: / }),
		).toHaveLength(2);
		expect(card().queryByRole("list", { name: /^Su valor entre/ })).toBeNull();
	});

	test("the wheel beside it has a line of its own for what is lit", async () => {
		const { user } = await open({ players: four });
		await user.click(rowOf("Kilnara"));
		await ranking();
		const wedge = document.querySelector('[data-wedge="lanes"]') as Element;
		expect(card().queryByText(/^\d+\.º de \d+ Mid$/)).toBeNull();
		await user.hover(wedge);
		expect(card().getByText(/^\d+\.º de \d+ Mid$/)).toBeTruthy();
		// The value does not move.
		expect(await ranking()).toHaveLength(3);
		await user.unhover(wedge);
		expect(card().queryByText(/^\d+\.º de \d+ Mid$/)).toBeNull();
	});

	test("a free agent has a value and nobody to be compared with", async () => {
		const { user } = await open({
			free: ["shoal-mid"],
			players: { "shoal-mid": { status: "free", contract: null } },
		});
		await user.click(rowOf("Tidewren"));
		await card().findByRole("img", { name: /^Valor: entre/ });
		expect(card().queryByRole("list", { name: /^Su valor entre/ })).toBeNull();
	});

	test("the staff's has it too, also from the Database", async () => {
		const { user, sidebar } = await open();
		await user.click(sidebar.getByRole("button", { name: "Base de datos" }));
		await user.click(await screen.findByText("Staff", { selector: "label *" }));
		await user.click(await screen.findByText("Ana", { selector: "td *" }));
		expect(
			await card().findByRole("img", {
				name: /^Valor: entre .* dólares\. Lo estima Cy\. .*Puesto bien pagado/,
			}),
		).toBeTruthy();
	});

	describe("the staff's neighbours", () => {
		/** The rows of a head coach's ranking, from the Database. */
		const coach = async (coaches: Record<string, MoneyRange>) => {
			const { user, sidebar } = await open({ coaches });
			await user.click(sidebar.getByRole("button", { name: "Base de datos" }));
			await user.click(
				await screen.findByText("Staff", { selector: "label *" }),
			);
			await user.click(await screen.findByText("Ana", { selector: "td *" }));
			const list = await card().findByRole("list", { name: /^Su valor entre/ });
			return within(list)
				.getAllByRole("listitem")
				.map((item) => plain(item.textContent));
		};

		test("are those of the same post in the league, with their places", async () => {
			expect(
				await coach({
					ana: { min: 400_000, max: 500_000 },
					shoal: { min: 900_000, max: 1_100_000 },
					breakwater: { min: 100_000, max: 200_000 },
					sunspoke: { min: 600_000, max: 700_000 },
				}),
			).toEqual([
				expect.stringMatching(/^2\.º.*sunspoke/),
				expect.stringMatching(/^3\.ºAna/),
				expect.stringMatching(/^4\.º.*breakwater/),
			]);
		});

		test("ranges that only touch in euros make the place an estimate", async () => {
			currency.set("eur");
			const rows = await coach({
				ana: { min: 400_000, max: 610_000 },
				shoal: { min: 620_000, max: 900_000 },
			});
			expect(rows.find((row) => row.includes("Ana"))).toContain("(estimado)");
		});
	});
});
