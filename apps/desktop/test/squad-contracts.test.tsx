import type {
	CareerFinances,
	CareerOverview,
	MarketPlayers,
	SavedMarket,
} from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { currency } from "../src/renderer/settings/currency";
import { careersCore, type SavedState } from "./careers-core";
import { openCareer } from "./open-career";
import { plain } from "./open-market";
import { careerWith, PLAYER, request } from "./seed-market";
import { recounted } from "./with-finances";
import { withViews } from "./with-views";

// Plan 15, N1 to N5 and A2 (#1890), with the real core: the contracts of the
// user's players in Squad.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	currency.set("usd");
	setViewportHeight(720);
});

const careers = careersCore();
type Terms = Partial<MarketPlayers[number]>;

interface Setup {
	locale?: string;
	seed?: (state: SavedState) => Partial<SavedMarket>;
	/** What the market says of some players, by id. */
	players?: Record<string, Terms>;
	finances?: (view: CareerFinances) => CareerFinances;
	career?: (view: CareerOverview) => CareerOverview;
	/** The market is closed. */
	closed?: boolean;
	/** The core cannot say what the players earn. */
	failing?: boolean;
}

const contract = (
	salary: number,
	untilSeason: number,
	rest: Partial<NonNullable<MarketPlayers[number]["contract"]>> = {},
): Terms => ({
	contract: { salary, untilSeason, buyout: null, estimated: [], ...rest },
});

async function openContracts({
	locale = "es-ES",
	seed = () => ({}),
	players = {},
	finances = (view) => view,
	career = (view) => view,
	closed = false,
	failing = false,
}: Setup = {}) {
	careerWith(careers, seed);
	const apis = careers.apis();
	withViews(apis, {
		"market.players": (rows) =>
			rows.map((row) => ({ ...row, ...players[row.player] })),
		"market.overview": (view) =>
			view &&
			(closed ? { ...view, window: { status: "closed", opens: 63 } } : view),
		// What the core refuses with it closed, by its own rule.
		"market.outlook": (view) =>
			view && closed
				? {
						...view,
						actions: {
							...view.actions,
							release: {
								cost: 0,
								refusal: { code: "window-closed", params: {} },
							},
						},
					}
				: view,
		"career.finances": (view) => view && recounted(finances(view)),
		"career.overview": (view) => view && career(view),
	});
	const query = apis.core.query.getMockImplementation();
	if (failing && query)
		apis.core.query.mockImplementation(
			async (asked) =>
				(asked.kind === "market.players"
					? { ok: false, error: { code: "internal-error", params: {} } }
					: await query(asked)) as never,
		);
	const opened = await openCareer({ ...careers, apis: () => apis }, locale);
	const es = locale === "es-ES";
	await opened.user.click(
		opened.sidebar.getByRole("button", { name: es ? "Plantilla" : "Roster" }),
	);
	await opened.user.click(
		await screen.findByRole("radio", { name: es ? "Contratos" : "Contracts" }),
	);
	return opened;
}

const table = (name = "Contratos") => screen.findByRole("table", { name });
const rowsOf = async (name?: string) =>
	within(await table(name))
		.getAllByRole("row")
		.slice(1) as HTMLTableRowElement[];
const rowOf = async (handle: string) => {
	const row = (await rowsOf()).find((one) => one.textContent?.includes(handle));
	if (!row) throw new Error(`no row of ${handle}`);
	return row;
};
const says = async (handle: string) => plain((await rowOf(handle)).textContent);
const summary = async () =>
	plain((await screen.findByRole("region", { name: "Sueldos" })).textContent);

describe("the table (N1, N3)", () => {
	test("first who ends first, then who earns the most", async () => {
		await openContracts({
			players: {
				"forge-top": contract(100_000, 2027),
				"forge-jungle": contract(200_000, 2026),
				"forge-mid": contract(300_000, 2027),
				"forge-bot": contract(400_000, 2028),
				"forge-support": contract(350_000, 2026),
				[PLAYER]: contract(50_000, 2026),
			},
		});
		const salaries = (await rowsOf()).map(
			(row) => plain(row.textContent).match(/\d{2,3}\.000 \$/)?.[0],
		);
		expect(salaries).toEqual([
			"350.000 $",
			"200.000 $",
			"50.000 $",
			"300.000 $",
			"100.000 $",
			"400.000 $",
		]);
	});

	test("each says his salary, his end, his value and his clause", async () => {
		await openContracts({
			players: {
				"forge-mid": {
					...contract(239_085, 2027, {
						buyout: 850_000,
						estimated: ["salary"],
					}),
					value: { min: 560_000, max: 810_000 },
				},
			},
		});
		const said = await says("Kilnara");
		expect(said).toContain("239.085 $");
		expect(said).toContain("(estimado)");
		expect(said).toContain("Hasta 2027");
		expect(said).not.toContain("Acaba este año");
		const row = within(await rowOf("Kilnara"));
		expect(
			plain(
				row
					.getByRole("img", { name: /^Lo que vale/ })
					.getAttribute("aria-label"),
			),
		).toBe(
			"Lo que vale: entre 0,56 y 0,81 millones de dólares. Cláusula: 0,85 M$. Es lo que suele pagarse por un jugador así, estimado.",
		);
	});

	test("without a clause there is none", async () => {
		await openContracts({ players: { "forge-mid": contract(100_000, 2027) } });
		const row = within(await rowOf("Kilnara"));
		expect(
			row.getByRole("img", { name: /^Lo que vale/ }).getAttribute("aria-label"),
		).not.toContain("Cláusula");
	});

	test.each([
		["everybody", 2026, 6],
		["nobody", 2027, 0],
	])("%s ends this year", async (_, year, count) => {
		await openContracts({
			players: Object.fromEntries(
				["top", "jungle", "mid", "bot", "support", "sub"].map((role) => [
					`forge-${role}`,
					contract(100_000, year),
				]),
			),
		});
		const ending = (await rowsOf()).filter((row) =>
			row.textContent?.includes("Acaba este año"),
		);
		expect(ending).toHaveLength(count);
	});

	test.each([
		["without a contract", { contract: null }],
		["whose contract is over", contract(123_000, 2025, { buyout: 700_000 })],
	])("one %s says so, last and with no figures of it", async (_, terms) => {
		await openContracts({ players: { "forge-mid": terms } });
		const said = await says("Kilnara");
		expect(said).toContain("Sin contrato en vigor");
		expect(said).not.toContain("123.000 $");
		const rows = await rowsOf();
		expect(rows.at(-1)?.textContent).toContain("Kilnara");
		expect(
			within(rows.at(-1) as HTMLElement)
				.getByRole("img", { name: /^Lo que vale/ })
				.getAttribute("aria-label"),
		).not.toContain("Cláusula");
	});

	describe("the drawing of the value", () => {
		const drawing = async (
			value: { min: number; max: number },
			buyout: number | null,
		) => {
			await openContracts({
				players: {
					...Object.fromEntries(
						["top", "jungle", "bot", "support", "sub"].map((role) => [
							`forge-${role}`,
							{
								...contract(100_000, 2027, { buyout: 800_000 }),
								value: { min: 33_000, max: 60_000 },
							},
						]),
					),
					"forge-mid": {
						...(buyout === null
							? { contract: null }
							: contract(100_000, 2027, { buyout })),
						value,
					},
				},
			});
			const [left, bar, right] = [
				...within(await rowOf("Kilnara")).getByRole("img", {
					name: /^Lo que vale/,
				}).children,
			] as HTMLElement[];
			const [stretch, line] = [...(bar?.children ?? [])] as HTMLElement[];
			return {
				left: plain(left?.textContent),
				right: plain(right?.textContent),
				stretch: stretch?.style,
				line: line?.style.left,
			};
		};

		test("without a contract the clause stays empty and the range stays on scale", async () => {
			const { left, right, stretch } = await drawing(
				{ min: 400_000, max: 400_000 },
				null,
			);
			expect(left).toBe("0,4–0,4 M$");
			expect(right).toBe("");
			expect(stretch?.left).toBe("50%");
			expect(stretch?.width).toBe("0%");
		});

		test("even a small clause uses the column unit", async () => {
			const { right } = await drawing({ min: 33_000, max: 60_000 }, 7_000);
			expect(right).toBe("0,007 M$");
		});

		test("a low clause stays on the right, with all rows in millions", async () => {
			const { left, right, line, stretch } = await drawing(
				{ min: 400_000, max: 600_000 },
				200_000,
			);
			expect(left).toBe("0,4–0,6 M$");
			expect(right).toBe("0,20 M$");
			expect(line).toBe("25%");
			expect(await says("forge sub")).toContain("0,033–0,06 M$");
			expect(Number.parseFloat(stretch?.left ?? "")).toBeCloseTo(50);
		});

		test("one inside it goes after, in its place", async () => {
			const { left, right, line, stretch } = await drawing(
				{ min: 400_000, max: 600_000 },
				450_000,
			);
			expect(left).toBe("0,4–0,6 M$");
			expect(right).toBe("0,45 M$");
			expect(line).toBe("56.25%");
			expect(stretch?.width).toBe("25%");
		});
	});

	test("who is for sale and who asks for something", async () => {
		const { user } = await openContracts({
			seed: () => ({
				listed: ["forge-mid"] as unknown as SavedMarket["listed"] & {},
				requests: [request({ kind: "leave" })],
			}),
		});
		const sale = within(await rowOf("Kilnara")).getByRole("img", {
			name: "En venta",
		});
		await user.hover(sale);
		expect((await screen.findByRole("tooltip")).textContent).toContain(
			"Podrán ofrecer por él",
		);
		const asking = within(await rowOf("forge sub")).getByRole("img", {
			name: /pide salir/,
		});
		await user.hover(asking);
		await waitFor(() =>
			expect(screen.getByRole("tooltip").textContent).toMatch(
				/pide salir.*(Hasta el|Antes de continuar)/,
			),
		);
		expect(
			within(await rowOf("Emberjaw")).queryByRole("img", { name: "En venta" }),
		).toBeNull();
	});
});

describe("the summary (N2)", () => {
	test("is valid HTML, which React would complain of", async () => {
		const complaints = vi.spyOn(console, "error");
		await openContracts();
		await summary();
		expect(
			complaints.mock.calls.filter(([message]) =>
				/cannot (be a descendant|contain)/.test(String(message)),
			),
		).toEqual([]);
		complaints.mockRestore();
	});

	test("what is left, the parts and the cap", async () => {
		await openContracts({
			finances: (view) => ({
				...view,
				wages: {
					value: 1_320_000,
					parts: { players: 1_160_000, staff: 160_000 },
				},
				wageCap: { ...view.wageCap, value: 2_370_000 },
				leagueCap: null,
				left: { ...view.left, wages: 1_050_000 },
			}),
		});
		const said = await summary();
		expect(said).toContain("1,05 M$ para sueldos");
		expect(said).toContain("Jugadores 1,16 M$");
		expect(said).toContain("Staff 0,16 M$");
		expect(said).toContain("Libre 1,05 M$");
		expect(said).toContain("Tope 2,37 M$");
		expect(said).toContain("6 jugadores");
	});

	test("over the cap says it in words", async () => {
		await openContracts({
			finances: (view) => ({
				...view,
				leagueCap: null,
				left: { ...view.left, wages: -120_000 },
			}),
		});
		const said = await summary();
		expect(said).toContain("0,12 M$ por encima del tope de sueldos");
		expect(said).not.toContain("Libre");
	});

	test("the cap of the league is marked when it is estimated", async () => {
		await openContracts({
			finances: (view) => ({
				...view,
				leagueCap: { value: 1_000_000, estimated: true, left: 20_000 },
				left: { ...view.left, wages: 900_000 },
			}),
		});
		expect(await summary()).toMatch(/Tope 1,00 M\$\* \(estimado\)/);
	});
});

describe("his card (N4, N5, A2)", () => {
	const dialog = async () => within(await screen.findByRole("dialog"));

	test("«Renovar» opens it on «Contrato», and gives the focus back", async () => {
		const { user } = await openContracts();
		const button = within(await rowOf("Kilnara")).getByRole("button", {
			name: "Renovar a Kilnara",
		});
		await user.click(button);
		const card = await dialog();
		expect(
			(
				(await card.findByRole("radio", {
					name: "Contrato",
				})) as HTMLInputElement
			).checked,
		).toBe(true);
		expect(screen.getAllByRole("dialog")).toHaveLength(1);
		await user.keyboard("{Escape}");
		await waitFor(() => expect(document.activeElement).toBe(button));
	});

	test("after putting him up for sale, the focus goes to his row", async () => {
		const { user } = await openContracts();
		await user.click(
			within(await rowOf("Kilnara")).getByRole("button", { name: /^Renovar/ }),
		);
		const card = await dialog();
		await user.click(
			await card.findByRole("button", { name: "Poner en venta" }),
		);
		await card.findByRole("button", { name: "Quitar de la venta" });
		await user.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		const row = await rowOf("Kilnara");
		expect(row.contains(document.activeElement)).toBe(true);
	});

	test("and after renewing him", async () => {
		const { user } = await openContracts();
		await user.click(
			within(await rowOf("forge sub")).getByRole("button", {
				name: /^Renovar/,
			}),
		);
		const card = await dialog();
		const before = await says("forge sub");
		await user.click(await card.findByRole("button", { name: "Renovar" }));
		const send = await card.findByRole("button", { name: /^Renovar por/ });
		await waitFor(() =>
			expect(send.getAttribute("aria-disabled")).not.toBe("true"),
		);
		await user.click(send);
		// He asks for more, which he gets.
		await user.click(await card.findByRole("button", { name: /^Darle / }));
		await waitFor(async () => expect(await says("forge sub")).not.toBe(before));
		await user.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		const row = await rowOf("forge sub");
		expect(row.contains(document.activeElement)).toBe(true);
	});

	test("so does the row, from the keyboard", async () => {
		const { user } = await openContracts();
		const row = await rowOf("Kilnara");
		row.focus();
		await user.keyboard("{Enter}");
		expect(
			await (await dialog()).findByRole("region", { name: /^Kilnara/ }),
		).toBeTruthy();
		await user.keyboard("{Escape}");
		await waitFor(() => expect(document.activeElement).toBe(row));
	});

	test("with the market closed he can be renewed but not released", async () => {
		const { user } = await openContracts({ closed: true });
		await user.click(
			within(await rowOf("forge sub")).getByRole("button", {
				name: /^Renovar/,
			}),
		);
		const card = await dialog();
		const isOff = (name: string | RegExp) =>
			card.getByRole("button", { name }).getAttribute("aria-disabled") ===
			"true";
		await card.findByRole("button", { name: "Renovar" });
		expect(isOff("Renovar")).toBe(false);
		expect(isOff("Rescindir")).toBe(true);
	});

	test("releasing him asks first, with what it costs and what it frees", async () => {
		const { user } = await openContracts({
			players: { [PLAYER]: contract(432_100, 2027) },
		});
		await user.click(await rowOf("forge sub"));
		const card = await dialog();
		await user.click(await card.findByRole("button", { name: "Rescindir" }));
		const confirm = await card.findByRole("button", {
			name: /^Rescindir por /,
		});
		const note = document.getElementById(
			confirm.getAttribute("aria-describedby") ?? "",
		);
		expect(plain(note?.textContent)).toBe(
			"Se queda libre hoy. Liberas 0,43 M$ para sueldos",
		);
		expect(await rowsOf()).toHaveLength(6);
	});

	test("once he is gone, so is his row, and the focus stays in the view", async () => {
		const { user } = await openContracts();
		await user.click(await rowOf("forge sub"));
		const card = await dialog();
		await user.click(await card.findByRole("button", { name: "Rescindir" }));
		await user.click(
			await card.findByRole("button", { name: /^Rescindir por / }),
		);
		await waitFor(async () => expect(await rowsOf()).toHaveLength(5));
		await user.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		await waitFor(() => expect(document.activeElement).not.toBe(document.body));
	});
});

describe("the states", () => {
	test("sacked, there is no team and no views", async () => {
		const id = careerWith(careers, () => ({}));
		careers.edit(id, (state) => {
			state.sacked = { season: 2026, reason: "grave" };
		});
		const { user, sidebar } = await openCareer(careers);
		await user.click(sidebar.getByRole("button", { name: "Plantilla" }));
		await screen.findByText("No tienes equipo");
		expect(screen.queryByRole("radio", { name: "Contratos" })).toBeNull();
	});

	test("an error of the core is told, and the other view still works", async () => {
		const { user } = await openContracts({ failing: true });
		await screen.findByRole("alert");
		await user.click(screen.getByRole("radio", { name: "Equipo" }));
		expect(await table("Plantilla")).toBeTruthy();
	});

	test("in English and in euros", async () => {
		currency.set("eur");
		await openContracts({
			locale: "en-US",
			players: { "forge-mid": contract(113_000, 2026) },
		});
		const row = (await rowsOf("Contracts")).find((one) =>
			one.textContent?.includes("Kilnara"),
		);
		expect(row?.textContent).toContain("€100,000");
		expect(row?.textContent).toContain("Ends this year");
		expect(
			within(row as HTMLElement).getByRole("button", {
				name: "Renew Kilnara",
			}),
		).toBeTruthy();
	});
});
