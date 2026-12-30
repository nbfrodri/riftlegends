import {
	type CareerFinances,
	STAFF_ATTRIBUTES,
	staffMember,
} from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { currency } from "../src/renderer/settings/currency";
import { careersCore } from "./careers-core";
import { promise, withDecisions } from "./decision-kit";
import { openCareer } from "./open-career";
import { withFinances } from "./with-finances";

// Plan 30, U1 (#1622), with the real core and a fictional career: Finances
// answers how much can be spent and paid, shows the season's money as a flow
// and who earns what until when, and Inicio, the two answers. A figure is short
// on screen; its name has it whole, with its breakdown, as its tooltip does.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	currency.set("usd");
});

const careers = careersCore();

const coach = staffMember.parse({
	id: "ana",
	team: "forge",
	name: "Ana",
	knownRole: { role: "headCoach" },
	attributes: Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, 60])),
	nationality: "ES",
	languages: ["es"],
});

const texts = {
	"es-ES": {
		finances: "Finanzas",
		budget: "Presupuesto de fichajes",
		wages: "Sueldos",
		contracts: "Contratos",
		spend: (amount: string) => `Puedes gastar ${amount} en fichajes`,
		pay: (amount: string) => `Puedes pagar ${amount} más en sueldos`,
		steps: ["Entra este año", "Se reparte", "A dónde va"],
		fans: "Afición",
		players: "Jugadores",
		staff: "Staff",
		homeLeft: "Para fichar",
		homeRoom: "Para sueldos",
		estimated: "(estimado)",
		money: (amount: number) =>
			`${String(amount).replace(/\B(?=(\d{3})+$)/g, ".")} $`,
		short: (amount: number) =>
			`${(amount / 1e6).toFixed(2).replace(".", ",")} M$`,
	},
	"en-US": {
		finances: "Finances",
		budget: "Transfer budget",
		wages: "Wages",
		contracts: "Contracts",
		spend: (amount: string) => `You can spend ${amount} on transfers`,
		pay: (amount: string) => `You can pay ${amount} more in wages`,
		steps: ["Coming in this year", "Shared out", "Where it goes"],
		fans: "Fans",
		players: "Players",
		staff: "Staff",
		homeLeft: "For transfers",
		homeRoom: "For wages",
		estimated: "(estimated)",
		money: (amount: number) =>
			`$${String(amount).replace(/\B(?=(\d{3})+$)/g, ",")}`,
		short: (amount: number) => `$${(amount / 1e6).toFixed(2)}M`,
	},
} as const;
type Locale = keyof typeof texts;
const es = texts["es-ES"];

const plain = (element: Element | null | undefined) =>
	element?.textContent?.replace(/\u00a0|\u202f/g, " ") ?? "";

/** A career on Inicio whose finances are `change` of what the core says. */
async function open(
	locale: Locale = "es-ES",
	change: (view: CareerFinances) => CareerFinances = (view) => view,
	promises: Parameters<typeof withDecisions>[2] = [],
) {
	careers.create({ name: "Forge", staff: [coach] });
	const apis = careers.apis();
	withDecisions(apis, null, promises);
	let view: CareerFinances | undefined;
	withFinances(apis, (real) => {
		view = change(real);
		return view;
	});
	const career = await openCareer({ ...careers, apis: () => apis }, locale);
	await waitFor(() => expect(view).toBeDefined());
	return { ...career, view: view as CareerFinances };
}

/** The same, on its Finances screen. */
async function openFinances(...from: Parameters<typeof open>) {
	const career = await open(...from);
	const says = texts[from[0] ?? "es-ES"];
	await career.user.click(
		career.sidebar.getByRole("button", { name: says.finances }),
	);
	await screen.findByRole("region", { name: says.contracts });
	return career;
}

const region = (name: string) => screen.getByRole("region", { name });
/** The names of the figures in `scope`: what a screen reader says of each. */
const figures = (scope: HTMLElement) =>
	within(scope)
		.queryAllByRole("img")
		.map((figure) => clean(figure.getAttribute("aria-label")));
const clean = (text: string | null) =>
	(text ?? "").replace(/\u00a0|\u202f/g, " ");
const figure = (scope: HTMLElement, label: string) =>
	figures(scope).find((name) => name.startsWith(label));
/** The list under one of the titles of the flow. */
const step = (title: string) => screen.getByRole("list", { name: title });

describe.each(Object.keys(texts) as Locale[])("Finances in %s", (locale) => {
	const says = texts[locale];

	test("answers how much can be spent on signings and paid in wages", async () => {
		const { view } = await openFinances(locale);
		expect(plain(region(says.budget))).toContain(
			says.spend(says.short(view.left.transfers)),
		);
		expect(plain(region(says.wages))).toContain(
			says.pay(says.short(view.left.wages)),
		);
	});

	test("shows where the money comes from, how it is shared and where it goes", async () => {
		const { view } = await openFinances(locale);
		const [comes, shared, goes] = says.steps.map(step);
		if (!comes || !shared || !goes) throw new Error("a step is missing");
		expect(figure(comes, says.fans)).toBe(
			`${says.fans}: ${says.money(view.income.parts.fans)}`,
		);
		expect(figures(shared)).toHaveLength(3);
		expect(figure(shared, says.wages)).toContain(
			`${says.wages}: ${says.money(view.wageCap.value)}`,
		);
		expect(figure(goes, says.players)).toBe(
			`${says.players}: ${says.money(view.wages.parts.players)}`,
		);
		expect(figure(goes, says.staff)).toBe(
			`${says.staff}: ${says.money(view.wages.parts.staff)}`,
		);
		// Nothing was bought or offered, so nothing says so.
		expect(figures(goes)).toHaveLength(4);
	});

	test("groups the contracts by the year they end, with post, wage and what is estimated", async () => {
		const { view } = await openFinances(locale);
		const contracts = region(says.contracts);
		expect(within(contracts).getAllByRole("listitem")).toHaveLength(
			view.contracts.length,
		);
		const years = [
			...new Set(view.contracts.map(({ untilSeason }) => untilSeason)),
		].sort();
		expect(within(contracts).getAllByRole("list")).toHaveLength(years.length);
		const staff = view.contracts.find((contract) => "staff" in contract);
		const ana = figure(contracts, "Ana");
		expect(ana).toContain("Head coach");
		expect(ana).toContain(says.money(staff?.salary ?? 0));
		expect(ana).toContain(String(staff?.untilSeason));
		expect(ana?.split(says.estimated)).toHaveLength(3);
		expect(plain(contracts)).toContain(says.short(staff?.salary ?? 0));
	});
});

test("nothing in Finances can be changed", async () => {
	await openFinances();
	const main = within(
		screen.getByRole("heading", { level: 1 }).closest("section") as HTMLElement,
	);
	for (const role of ["textbox", "combobox", "spinbutton", "slider", "button"])
		expect(main.queryByRole(role)).toBeNull();
});

test("the contracts that end this year go first and say so", async () => {
	await openFinances("es-ES", (view) => ({
		...view,
		contracts: view.contracts.map((contract, i) => ({
			...contract,
			untilSeason: view.season + (i === 1 ? 0 : 2),
		})),
	}));
	const soon = within(region(es.contracts)).getByRole("list", {
		name: "Acaban contrato este año",
	});
	expect(within(soon).getAllByRole("listitem")).toHaveLength(1);
	expect(
		within(region(es.contracts))
			.getAllByRole("heading", { level: 3 })
			.map(plain),
	).toEqual(["Acaban contrato este año", "Acaban en 2028"]);
});

const busy = (view: CareerFinances): CareerFinances => ({
	...view,
	income: {
		value: 5000,
		parts: { distribution: 400, sponsorship: 1000, prizes: 600, fans: 3000 },
	},
	transferBudget: {
		value: 900,
		parts: { base: 1000, objectives: -500, carryover: 150, granted: 250 },
	},
	wageCap: { value: 3000, parts: { base: 3000, leagueMinimum: 0 } },
	wages: { value: 2000, parts: { players: 1500, staff: 500 } },
	moved: { sale: 400, transfer: 300, buyout: 200, release: 50 },
	reserved: { transfers: 100, wages: 70 },
	left: { transfers: 650, wages: 930 },
	leagueCap: { value: 2500, estimated: true, left: 430 },
});

test("every figure tells its breakdown: the board's, what is held and the league's cap", async () => {
	await openFinances("es-ES", busy);
	const board =
		"Presupuesto de la directiva: 900 $. Parte de los ingresos: 1.000 $. Recorte por objetivos no cumplidos: 500 $. Mitad de lo que sobró el año pasado: 150 $. Concedido al pedir más: 250 $. Ventas: 400 $. Gastado: 550 $. Reservado en ofertas sin respuesta: 100 $";
	expect(figure(region(es.budget), "Libre para fichar")).toBe(
		`Libre para fichar: 650 $. ${board}. Fallar un objetivo por poco recorta lo mismo.`,
	);
	expect(figure(region(es.wages), "Libre para sueldos")).toBe(
		"Libre para sueldos: 430 $. Tope de la directiva: 3.000 $. Tope de la liga: 2.500 $ (estimado). Sueldos firmados: 2.000 $. Reservado en ofertas sin respuesta: 70 $. Cuenta el tope de la liga, el más bajo de los dos.",
	);
	const [comes, shared, goes] = es.steps.map(step);
	if (!comes || !shared || !goes) throw new Error("a step is missing");
	expect(figures(comes).slice(2)).toEqual([
		"Liga y premios: 1.000 $. Reparto de la liga: 400 $. Premios: 600 $",
		"Extra de la directiva: 400 $. Mitad de lo que sobró el año pasado: 150 $. Concedido al pedir más: 250 $. Es solo para fichajes y se suma a los ingresos del club.",
		"Ventas: 400 $. Es solo para fichajes y se suma a los ingresos del club.",
	]);
	expect(figure(shared, "Se lo queda el club")).toBe(
		"Se lo queda el club: 2.000 $. Gastos del club: 1.000 $. Recorte por objetivos no cumplidos: 500 $. Lo permite la directiva, pero no el tope de la liga: 500 $. Fallar un objetivo por poco recorta lo mismo.",
	);
	expect(figures(goes).slice(0, 3)).toEqual([
		"Gastado: 550 $. Traspasos: 300 $. Cláusulas: 200 $. Rescisiones: 50 $",
		"Esperando respuesta: 100 $. Queda libre si la oferta no sale adelante.",
		"Libre para fichar: 650 $",
	]);
});

test("each part of a bar has a name, even one too short for its label", async () => {
	await openFinances("es-ES", busy);
	const bar = (name: string) => figures(within(region(name)).getByRole("list"));
	expect(bar(es.budget).map((name) => name.split(". ")[0])).toEqual([
		"Traspasos: 300 $",
		"Cláusulas: 200 $",
		"Rescisiones: 50 $",
		"Esperando respuesta: 100 $",
		"Libre para fichar: 650 $",
	]);
	expect(bar(es.wages).map((name) => name.split(". ")[0])).toEqual([
		"Jugadores: 1.500 $",
		"Staff: 500 $",
		"Esperando respuesta: 70 $",
		"Libre para sueldos: 430 $",
	]);
});

test("a figure opens the tooltip with its breakdown from the keyboard", async () => {
	const { user } = await openFinances("es-ES", busy);
	const [comes] = es.steps.map(step);
	const league = within(comes as HTMLElement).getByRole("img", {
		name: /^Liga y premios/,
	});
	for (let i = 0; i < 40 && document.activeElement !== league; i++)
		await user.tab();
	expect(document.activeElement).toBe(league);
	const tooltip = await screen.findByRole("tooltip");
	expect(plain(tooltip)).toContain("1.000 $");
	expect(
		within(tooltip)
			.getAllByRole("term")
			.map((term) => `${plain(term)}: ${plain(term.nextElementSibling)}`),
	).toEqual(["Reparto de la liga: 400 $", "Premios: 600 $"]);
});

test.each([
	{ cap: 700, left: 100, free: 100, by: /Cuenta el tope de la liga/ },
	{ cap: 950, left: 350, free: 300, by: /Cuenta el tope de la directiva/ },
])(
	"with a cap of the league of $cap, the lower of the two counts",
	async ({ cap, left, free, by }) => {
		await openFinances("es-ES", (view) => ({
			...view,
			wageCap: { value: 900, parts: { base: 900, leagueMinimum: 0 } },
			wages: { value: 600, parts: { players: 500, staff: 100 } },
			left: { ...view.left, wages: 300 },
			leagueCap: { value: cap, estimated: true, left },
		}));
		const wages = region(es.wages);
		expect(plain(wages)).toContain(es.pay(`${free} $`));
		expect(plain(wages)).toContain(`Tope ${Math.min(cap, 900)} $`);
		expect(figure(wages, "Libre para sueldos")).toMatch(by);
	},
);

test("in a league without a cap only the board's counts, and nothing says otherwise", async () => {
	await openFinances("es-ES", (view) => ({ ...view, leagueCap: null }));
	const all = [
		...figures(region(es.wages)),
		...es.steps.flatMap((title) => figures(step(title))),
	].join(" ");
	expect(all).toContain("Tope de la directiva");
	expect(all).not.toMatch(/tope de la liga/i);
});

test("over the cap says by how much, in red, and what it stops (P6)", async () => {
	await openFinances("es-ES", (view) => ({
		...busy(view),
		leagueCap: { value: 1750, estimated: true, left: -250 },
		reserved: { transfers: 0, wages: 0 },
		left: { transfers: 750, wages: 1000 },
	}));
	const wages = region(es.wages);
	expect(plain(wages)).toContain("Te pasas 250 $ del tope de sueldos");
	expect(
		within(wages)
			.getByText(/^250\s\$$/)
			.classList.contains("text-bad"),
	).toBe(true);
	expect(plain(wages)).toContain("No puedes fichar hasta bajar del tope");
	expect(figure(wages, "Por encima del tope")).toContain(
		"Los contratos firmados se respetan. Solo puedes renovar a alguien si con su nuevo sueldo vuelves a estar bajo el tope.",
	);
	// With money for signings, it does not say that it can be spent.
	expect(plain(region(es.budget))).toContain("Tienes 750 $ para fichajes");
	expect(plain(wages)).not.toMatch(/[-−]\d/);
});

test("with nothing left the answer is not green, and there is no free part", async () => {
	await openFinances("es-ES", (view) => ({
		...busy(view),
		moved: { sale: 0, transfer: 900, buyout: 0, release: 0 },
		reserved: { transfers: 0, wages: 0 },
		left: { transfers: 0, wages: 1000 },
	}));
	const budget = region(es.budget);
	expect(plain(budget)).toContain(es.spend("0 $"));
	expect(
		within(budget)
			.getByText(/^0\s\$$/)
			.classList.contains("text-good"),
	).toBe(false);
	expect(figures(within(budget).getByRole("list"))).toHaveLength(1);
});

test("in euros the parts of a breakdown add up to what is left", async () => {
	currency.set("eur");
	await openFinances("es-ES", (view) => ({
		...view,
		transferBudget: {
			value: 1_000_001,
			parts: { base: 1_000_001, objectives: 0, carryover: 0, granted: 0 },
		},
		moved: { sale: 100_003, transfer: 50_001, buyout: 0, release: 0 },
		reserved: { transfers: 30_001, wages: 0 },
		left: { ...view.left, transfers: 1_020_002 },
	}));
	const budget = region(es.budget);
	const [left = 0, board = 0, sales = 0, spent = 0, held = 0] = (
		figure(budget, "Libre para fichar") ?? ""
	)
		.split(". ")
		.map((line) => Number(line.replace(/\D/g, "")));
	expect(left).toBe(Math.round(1_020_002 / 1.13));
	expect(board + sales - spent - held).toBe(left);
	expect(plain(budget)).toContain(es.spend("0,90 M€"));
});

test("without a club there are no finances", async () => {
	const [id = ""] = careers.create({ name: "Forge" });
	careers.edit(id, (state) => {
		state.sacked = { season: 2026, reason: "repeated" };
	});
	const { user, sidebar } = await openCareer(careers);
	await user.click(sidebar.getByRole("button", { name: es.finances }));
	expect(await screen.findByText("No tienes equipo")).toBeTruthy();
});

describe("on Inicio", () => {
	test.each(Object.keys(texts) as Locale[])(
		"in %s, tells what is left of both limits and opens Finances",
		async (locale) => {
			const says = texts[locale];
			const { user, view } = await open(locale);
			const panel = within(
				await screen.findByRole("region", { name: says.finances }),
			);
			const button = panel.getByRole("button");
			expect(plain(button)).toContain(
				`${says.homeLeft} ${says.short(view.left.transfers)}`,
			);
			expect(plain(button)).toContain(
				`${says.homeRoom} ${says.short(view.left.wages)}`,
			);
			await user.click(button);
			expect(
				await screen.findByRole("heading", { level: 1, name: says.finances }),
			).toBeTruthy();
		},
	);

	test("the lower of the two caps counts, and over it says so", async () => {
		await open("es-ES", (view) => ({
			...view,
			left: { ...view.left, wages: 300 },
			leagueCap: { value: 700, estimated: true, left: -20 },
		}));
		const panel = await screen.findByRole("region", { name: es.finances });
		expect(plain(panel)).toContain("Te pasas en sueldos 20 $");
	});

	test("follows the board's answer to «Pedir más»", async () => {
		careers.create({ name: "Forge" });
		const { user, next } = await openCareer(careers);
		await next();
		const meeting = within(await screen.findByRole("dialog"));
		const panel = () =>
			plain(screen.getByRole("region", { name: es.finances, hidden: true }));
		const before = panel();
		await user.click(await meeting.findByRole("button", { name: "Pedir más" }));
		await waitFor(() => expect(panel()).not.toBe(before));
	});
});

describe("what the decisions move (#2090)", () => {
	const line = (
		kind: "transfers" | "wageCap",
		season: number,
		amount: number,
		change: object = {},
	) => ({
		...{ dilemma: `d${amount}`, situation: "board-challenge" },
		...{ kind, season, amount },
		...change,
	});
	const adjusted =
		(...lines: ((season: number) => object)[]) =>
		(view: CareerFinances): CareerFinances => ({
			...busy(view),
			adjusted: lines.map((of) => of(view.season)) as never,
		});
	const pending = () =>
		within(screen.getByRole("region", { name: /^Pendiente para \d+$/ }))
			.getAllByRole("listitem")
			.map(plain)
			.map((text) => text.replace(/\s+/g, " ").trim());

	test("has the name of the decision in the breakdown of each limit", async () => {
		await openFinances(
			"es-ES",
			adjusted(
				(season) => line("transfers", season, 208),
				(season) => line("wageCap", season, -90, { situation: undefined }),
			),
		);
		expect(figure(region(es.budget), "Libre para fichar")).toContain(
			"Concedido al pedir más: 250 $. El reto: +208 $. Ventas",
		);
		expect(figure(region(es.wages), "Libre para sueldos")).toContain(
			"Una decisión tuya: −90 $",
		);
		expect(screen.queryByRole("region", { name: /^Pendiente/ })).toBeNull();
	});

	test("shows on screen what is settled for next year", async () => {
		const { view } = await openFinances(
			"es-ES",
			adjusted((season) => line("transfers", season + 1, 260_000)),
		);
		expect(
			screen.getByRole("region", { name: `Pendiente para ${view.season + 1}` }),
		).toBeTruthy();
		expect(pending()).toEqual(["El reto +260.000 $ para fichar"]);
	});

	test("and both ends of what is promised, but not what is of this year", async () => {
		await openFinances("es-ES", undefined, [
			promise(),
			promise({
				dilemma: "other",
				kept: [{ kind: "transfers", season: "this", amount: 5, share: 0 }],
				broken: [],
			}),
		]);
		expect(pending()).toEqual([
			"El reto Si cumples +260.000 $ para fichar Si no cumples −156.000 $ para fichar",
		]);
	});
});
