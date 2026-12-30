import {
	type MarketSearches,
	marketSearches,
	type PlayerNeed,
} from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { currency } from "../src/renderer/settings/currency";
import { openMarket, plain, type Setup } from "./open-market";

// Ordering a search and reading its list (plan 58, U1 and U2; #2118), with the
// real core and a fictional career of four clubs.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	currency.set("usd");
	setViewportHeight(720);
});

const BO = { id: "bo", team: "forge", role: "assistantCoach" } as const;
const text = (element: Element | null) =>
	plain(element?.textContent).replace(/\s+/g, " ").trim();
const orderButton = () =>
	screen.findByRole("button", { name: "Encargar búsqueda" });
const toSearches = async ({ user }: Awaited<ReturnType<typeof openMarket>>) =>
	user.click(await screen.findByRole("radio", { name: "Búsquedas" }));

const need: PlayerNeed = {
	role: "top",
	profile: "winNow",
	transfers: 500_000,
	wages: 200_000,
	maxAge: 24,
	minLevel: 60,
};
type Found = MarketSearches["lists"][number]["found"];
const candidate = (player: string, change: object = {}) => ({
	player,
	interest: "willing",
	reasons: [{ kind: "upgrade", value: 4 }],
	salary: { min: 180_000, max: 210_000 },
	signed: false,
	clubClosed: false,
	...change,
});
const listed =
	(found: object, change: object = {}) =>
	(view: MarketSearches): MarketSearches =>
		marketSearches.parse({
			...view,
			lists: [
				{
					person: "cy",
					need,
					day: 0,
					until: 11,
					year: 2026,
					confidence: "sure",
					found: found as Found,
					...change,
				},
			],
		});

describe("ordering one", () => {
	test("says who can go, until when and what nobody does meanwhile", async () => {
		const { user, apis } = await opened({ staff: [BO] });
		await user.click(await orderButton());
		const dialog = await screen.findByRole("alertdialog", {
			name: "¿A quién buscas?",
		});
		const view = within(dialog);
		const cy = view.getByRole("radio", { name: /^cy/i, checked: true });
		expect(text(cy.closest("label"))).toMatch(
			/Analista \d+ días Bastante seguro/,
		);
		expect(text(dialog)).toMatch(/Vuelve el \d+ de \w+/);
		expect(text(dialog)).toMatch(/valores del Mercado son menos precisos/);
		await user.click(view.getByRole("radio", { name: /^bo/i }));
		expect(text(dialog)).toMatch(/no puedes pedir ayuda en el draft/);

		await user.click(view.getByRole("radio", { name: "Mid" }));
		await user.click(view.getByRole("radio", { name: "Con futuro" }));
		await user.click(view.getByRole("button", { name: "Encargar" }));
		await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
		expect(sent(apis, "search.start")).toMatchObject([
			{ person: "bo", need: { role: "mid", profile: "youth", maxAge: 99 } },
		]);
		// The view of the searches opens, with who is out.
		const out = await screen.findByRole("region", { name: "Buscando" });
		expect(text(out)).toMatch(/bo ?Busca Mid ?Faltan \d+ días ?Vuelve el/);
	});

	test("the limits are what the club has left, and move with the keyboard", async () => {
		const { user, apis } = await opened();
		await user.click(await orderButton());
		const view = within(await screen.findByRole("alertdialog"));
		const age = view.getByRole("slider", { name: "Edad máxima" });
		expect(age.getAttribute("aria-valuetext")).toBe("Da igual");
		age.focus();
		await user.keyboard("{ArrowLeft}");
		expect(age.getAttribute("aria-valuetext")).toBe("31");
		const level = view.getByRole("slider", { name: "Nivel mínimo" });
		level.focus();
		await user.keyboard("{ArrowRight}");
		expect(level.getAttribute("aria-valuetext")).toBe("50");
		const fee = view.getByRole("slider", { name: /^Por el traspaso/ });
		fee.focus();
		await user.keyboard("{Home}");
		await user.click(view.getByRole("button", { name: "Encargar" }));
		await waitFor(() =>
			expect(sent(apis, "search.start")).toMatchObject([
				{ need: { maxAge: 31, minLevel: 50, transfers: 0 } },
			]),
		);
	});

	test("nobody goes who would not be back this season, and it says so first", async () => {
		const late = (view: MarketSearches) => ({
			...view,
			available: view.available.map((own) => ({ ...own, inTime: false })),
		});
		const { user } = await opened({ searches: late });
		await user.click(await orderButton());
		const dialog = await screen.findByRole("alertdialog");
		const view = within(dialog);
		expect(
			view.getByRole<HTMLInputElement>("radio", { name: /^cy/i }).disabled,
		).toBe(true);
		expect(text(dialog)).toMatch(/con la temporada acabada/);
		expect(text(dialog)).toMatch(/Encárgalo cuando empiece la próxima/);
		const send = view.getByRole("button", { name: "Encargar" });
		expect(send.hasAttribute("data-disabled")).toBe(true);
	});

	test.each([
		[{ status: "open", closes: 4 }, true],
		[{ status: "open", closes: 200 }, false],
		[{ status: "closed", opens: 200 }, true],
		[{ status: "closed", opens: 2 }, false],
	] as const)(
		"with the market %o, warns of coming back to it closed: %s",
		async (window, warns) => {
			const { user } = await opened({
				overview: (view) => ({ ...view, window }),
			});
			await user.click(await orderButton());
			const dialog = await screen.findByRole("alertdialog");
			await within(dialog).findByText(/^Vuelve el/);
			expect(/Volverá con el mercado cerrado/.test(text(dialog))).toBe(warns);
		},
	);

	test("with everybody out it cannot be ordered, and it says why", async () => {
		await opened({ searches: (view) => ({ ...view, available: [] }) });
		const button = await orderButton();
		expect(button.hasAttribute("data-disabled")).toBe(true);
		expect(text(button.parentElement)).toMatch(/Necesitas un analista/);
	});

	test("calling them back ends it", async () => {
		const career = await opened();
		const { user, apis } = career;
		await user.click(await orderButton());
		await user.click(
			within(await screen.findByRole("alertdialog")).getByRole("button", {
				name: "Encargar",
			}),
		);
		await user.click(
			await screen.findByRole("button", {
				name: "Cancelar la búsqueda de Cy",
			}),
		);
		await screen.findByRole("heading", {
			name: "Todavía no has encargado ninguna búsqueda",
		});
		expect(sent(apis, "search.cancel")).toEqual([{ person: "cy" }]);
	});

	test("its facts are read again by what says the next day", async () => {
		const { tell, apis } = await opened();
		const asked = () =>
			apis.core.query.mock.calls.filter(
				([{ kind }]) => kind === "season.overview",
			).length;
		const before = asked();
		await tell("search.started");
		await waitFor(() => expect(asked()).toBeGreaterThan(before));
	});
});

describe("a list", () => {
	test("says why each one, what he costs and whether he would come", async () => {
		const career = await opened({
			players: {
				"shoal-top": { price: { min: 210_000, max: 280_000 } },
			},
			searches: listed({
				candidates: [
					candidate("shoal-top", {
						reasons: [
							{ kind: "upgrade", value: 4 },
							{ kind: "expiring", value: 2026 },
						],
					}),
					candidate("sunspoke-top", { interest: "persuadable" }),
				],
			}),
		});
		await toSearches(career);
		const list = await screen.findByRole("region", {
			name: "Lista de Top, de Cy",
		});
		expect(
			within(within(list).getByRole("list", { name: "Lo que pediste" }))
				.getAllByRole("listitem")
				.map(text),
		).toEqual([
			"Para ya",
			"Hasta 0,50 M$ de traspaso",
			"Hasta 200.000 $ al año",
			"Hasta 24 años",
			"Nivel 60 o más",
		]);
		expect(text(list)).toMatch(/Lo tiene claro/);
		await waitFor(() => expect(rowsIn(list)).toHaveLength(2));
		const [first, second] = rowsIn(list);
		expect(text(first as Element)).toMatch(
			/4 más que tu titular Acaba contrato en 2026 .*0,21.*0,28.*0,18.*0,21.*Querría venir/,
		);
		expect(text(second as Element)).toMatch(/Habría que convencerle/);
		await career.user.click(
			within(first as HTMLElement).getByRole("button", {
				name: /^Contrato de/,
			}),
		);
		const card = await screen.findByRole("dialog", { name: /^Ficha de/ });
		expect(
			within(card).getByRole("radio", { name: "Contrato", checked: true }),
		).toBeTruthy();
	});

	test("says whose club cannot sell now", async () => {
		const career = await opened({
			searches: listed({
				candidates: [
					candidate("shoal-top", { clubClosed: true }),
					candidate("sunspoke-top"),
				],
			}),
		});
		await toSearches(career);
		const list = await screen.findByRole("region", { name: /^Lista de Top/ });
		await waitFor(() => expect(rowsIn(list)).toHaveLength(2));
		expect(
			rowsIn(list).map((row) => text(row).includes("no puede vender ahora")),
		).toEqual([true, false]);
	});

	test("whoever has signed since stays, without a way to his contract", async () => {
		const career = await opened({
			searches: listed({
				candidates: [
					candidate("shoal-top", { signed: true }),
					candidate("forge-top", { signed: true }),
				],
			}),
		});
		await toSearches(career);
		const list = await screen.findByRole("region", { name: /^Lista de Top/ });
		await waitFor(() => expect(rowsIn(list)).toHaveLength(2));
		expect(rowsIn(list).map(text)).toEqual([
			expect.stringMatching(/Fichó por Shoal$/),
			expect.stringMatching(/Ya es tuyo$/),
		]);
		expect(within(list).queryByRole("button")).toBeNull();
	});

	test("with nobody, says what was in the way and asks again with it", async () => {
		const career = await opened({
			searches: listed({ limit: { minLevel: 55, maxAge: 26 } }),
		});
		await toSearches(career);
		const list = await screen.findByRole("region", { name: /^Lista de Top/ });
		expect(text(list)).toMatch(
			/Sí habría alguien con esto: hasta 26 años y nivel 55 o más\./,
		);
		await career.user.click(
			within(list).getByRole("button", { name: "Encargar otra" }),
		);
		const view = within(await screen.findByRole("alertdialog"));
		expect(
			view
				.getByRole("slider", { name: "Edad máxima" })
				.getAttribute("aria-valuetext"),
		).toBe("26");
		expect(
			view.getByRole("radio", { name: "Top", checked: true }),
		).toBeTruthy();
	});
});

const rowsIn = (list: HTMLElement) => [
	...list.querySelectorAll<HTMLElement>("ol > li"),
];

async function opened(setup: Setup = {}) {
	const career = await openMarket(setup);
	return { ...career, apis: career };
}

/** What the screen has sent of a kind. */
const sent = (
	{ core }: Pick<Awaited<ReturnType<typeof openMarket>>, "core">,
	kind: string,
) =>
	core.send.mock.calls.flatMap(([command]) =>
		command.kind === kind ? [command.payload] : [],
	);
