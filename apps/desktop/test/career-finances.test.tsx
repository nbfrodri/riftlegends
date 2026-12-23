import {
	type CareerFinances,
	STAFF_ATTRIBUTES,
	staffMember,
} from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { currency } from "../src/renderer/settings/currency";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { withFinances } from "./with-finances";

// Plan 30, U1 (#1622), with the real core and a fictional career: Finances
// tells what is left of the board's two limits, the year's income and spending
// by kind and who earns what until when, and Inicio, what is left.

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
		year: (year: number) => `Ingresos y gastos de ${year}`,
		income: "Ingresos",
		spending: "Gastos",
		contracts: "Contratos",
		left: (amount: string) => `Quedan ${amount}`,
		room: (amount: string) => `Margen de ${amount}`,
		homeLeft: "Queda para fichajes",
		homeRoom: "Margen de sueldos",
		estimated: "(estimado)",
		money: (amount: number) =>
			`${String(amount).replace(/\B(?=(\d{3})+$)/g, ".")} $`,
	},
	"en-US": {
		finances: "Finances",
		budget: "Transfer budget",
		wages: "Wages",
		year: (year: number) => `Income and spending in ${year}`,
		income: "Income",
		spending: "Spending",
		contracts: "Contracts",
		left: (amount: string) => `${amount} left`,
		room: (amount: string) => `Room for ${amount}`,
		homeLeft: "Left for transfers",
		homeRoom: "Room for wages",
		estimated: "(estimated)",
		money: (amount: number) =>
			`$${String(amount).replace(/\B(?=(\d{3})+$)/g, ",")}`,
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
) {
	careers.create({ name: "Forge", staff: [coach] });
	const apis = careers.apis();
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
	await screen.findByRole("table", { name: says.contracts });
	return career;
}

const region = (name: string) => screen.getByRole("region", { name });
/** The lines of a breakdown, as «name: amount». */
const lines = (scope: HTMLElement) =>
	within(scope)
		.queryAllByRole("term")
		.map((term) => `${plain(term)}: ${plain(term.nextElementSibling)}`);

describe.each(Object.keys(texts) as Locale[])("Finances in %s", (locale) => {
	const says = texts[locale];

	test("tells what is left of each limit", async () => {
		const { view } = await openFinances(locale);
		expect(plain(region(says.budget))).toContain(
			says.left(says.money(view.left.transfers)),
		);
		expect(plain(region(says.wages))).toContain(
			says.room(says.money(view.left.wages)),
		);
		expect(
			within(region(says.wages)).getByRole("meter").getAttribute("aria-label"),
		).toBe(says.wages);
	});

	test("tells the income and the spending of the year by kind", async () => {
		const { view } = await openFinances(locale);
		const year = within(region(says.year(view.season)));
		const income = year.getByRole("group", { name: says.income });
		expect(plain(income)).toContain(says.money(view.income.value));
		for (const part of Object.values(view.income.parts).filter(Boolean))
			expect(plain(income)).toContain(says.money(part));
		const spending = year.getByRole("group", { name: says.spending });
		expect(view.wages.parts.staff).toBeGreaterThan(0);
		for (const amount of [view.wages.value, ...Object.values(view.wages.parts)])
			expect(plain(spending)).toContain(says.money(amount));
		// Nothing was bought, so nothing says so.
		expect(lines(spending)).toHaveLength(2);
	});

	test("lists players and staff with their wage and when it ends, marked as estimated", async () => {
		const { view } = await openFinances(locale);
		const table = within(screen.getByRole("table", { name: says.contracts }));
		const rows = table.getAllByRole("row").slice(1);
		expect(rows).toHaveLength(view.contracts.length);
		// The highest wages first.
		const highest = Math.max(...view.contracts.map(({ salary }) => salary));
		expect(plain(rows[0])).toContain(says.money(highest));
		const staff = view.contracts.find((contract) => "staff" in contract);
		const row = plain(rows.find((each) => plain(each).includes("Ana")));
		expect(row).toContain("Head coach");
		expect(row).toContain(says.money(staff?.salary ?? 0));
		expect(row).toContain(String(staff?.untilSeason));
		expect(row.split(says.estimated)).toHaveLength(3);
	});
});

test("nothing in Finances can be changed", async () => {
	await openFinances();
	const main = within(
		screen.getByRole("heading", { level: 1 }).closest("section") as HTMLElement,
	);
	for (const role of ["textbox", "combobox", "spinbutton", "slider"])
		expect(main.queryByRole(role)).toBeNull();
	// The headers of the table sort it.
	for (const button of main.queryAllByRole("button"))
		expect(button.closest("th")).toBeTruthy();
});

test("breaks down the budget: what the board gave, what came in, went out and is held", async () => {
	await openFinances("es-ES", (view) => ({
		...view,
		transferBudget: {
			value: 900,
			parts: { base: 1000, objectives: -500, carryover: 150, granted: 250 },
		},
		moved: { sale: 400, transfer: 300, buyout: 200, release: 50 },
		reserved: { transfers: 100, wages: 0 },
		left: { ...view.left, transfers: 650 },
	}));
	const budget = region(es.budget);
	expect(plain(budget)).toContain("Quedan 650 $");
	expect(lines(budget)).toEqual([
		"Presupuesto de la directiva: 900 $",
		"Parte de los ingresos: 1.000 $",
		"Recorte por objetivos no cumplidos: 500 $",
		"Mitad de lo que sobró el año pasado: 150 $",
		"Concedido al pedir más: 250 $",
		"Ventas: 400 $",
		"Gastado: 550 $",
		"Reservado en ofertas sin respuesta: 100 $",
	]);
	const year = within(region(es.year(2026)));
	expect(lines(year.getByRole("group", { name: es.income }))).toContain(
		"Ventas: 400 $",
	);
	expect(
		lines(year.getByRole("group", { name: es.spending })).slice(2),
	).toEqual(["Traspasos: 300 $", "Cláusulas: 200 $", "Rescisiones: 50 $"]);
});

test.each([
	{ cap: 700, left: 100, room: "Margen de 100 $", note: /tope de la liga/ },
	{
		cap: 950,
		left: 350,
		room: "Margen de 300 $",
		note: /tope de la directiva/,
	},
])(
	"with a cap of the league of $cap, the lower of the two counts",
	async ({ cap, left, room, note }) => {
		await openFinances("es-ES", (view) => ({
			...view,
			wageCap: { value: 900, parts: { base: 900, leagueMinimum: 0 } },
			wages: { value: 600, parts: { players: 500, staff: 100 } },
			left: { ...view.left, wages: 300 },
			leagueCap: { value: cap, estimated: true, left },
		}));
		const wages = region(es.wages);
		expect(plain(wages)).toContain(room);
		expect(
			within(wages).getByText(/el más bajo de los dos/).textContent,
		).toMatch(note);
		expect(lines(wages)).toEqual([
			"Tope de la directiva: 900 $",
			`Tope de la liga: ${cap} $* (estimado)`,
			"Sueldos firmados: 600 $",
		]);
	},
);

test("over the cap says by how much, in red, and what it stops (P6)", async () => {
	await openFinances("es-ES", (view) => ({
		...view,
		left: { ...view.left, wages: -250 },
	}));
	const wages = region(es.wages);
	const over = within(wages).getByText(/250\s\$ por encima del tope/);
	expect(over.classList.contains("text-bad")).toBe(true);
	expect(within(wages).getByText(/no puedes fichar ni renovar/)).toBeTruthy();
	expect(plain(wages)).not.toMatch(/[-−]\d/);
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
	const [board = 0, sales = 0, spent = 0, held = 0] = lines(budget).map(
		(line) => Number(line.replace(/\D/g, "")),
	);
	expect(plain(budget)).toContain(
		`Quedan ${es.money(board + sales - spent - held).replace("$", "€")}`,
	);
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
				`${says.homeLeft} ${says.money(view.left.transfers)}`,
			);
			expect(plain(button)).toContain(
				`${says.homeRoom} ${says.money(view.left.wages)}`,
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
		expect(plain(panel)).toContain("Por encima del tope de sueldos 20 $");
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
