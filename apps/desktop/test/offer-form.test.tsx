import type { SavedMarket } from "@rift-legends/contracts";
import {
	act,
	cleanup,
	fireEvent,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { currency } from "../src/renderer/settings/currency";
import { careersCore, type SavedState } from "./careers-core";
import { openCareer } from "./open-career";
import { plain, rowOf } from "./open-market";
import { careerWith, PLAYER, request } from "./seed-market";

// Plan 17, O1 to O6 (#1886), with the real core: the form to offer, renew and
// pay the clause, in the card of a player.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	currency.set("usd");
	setViewportHeight(720);
});

const careers = careersCore();
type Seed = (state: SavedState) => Partial<SavedMarket>;
const nothing: Seed = () => ({});
const OTHER = "breakwater sub";
const OWN = "forge sub";

async function openCard(handle: string, seed = nothing, locale = "es-ES") {
	careerWith(careers, seed);
	const opened = await openCareer(careers, locale);
	const { user, sidebar } = opened;
	const es = locale === "es-ES";
	await user.click(
		sidebar.getByRole("button", { name: es ? "Mercado" : "Market" }),
	);
	await screen.findByRole("table");
	await user.click(rowOf(handle));
	const dialog = await screen.findByRole("dialog");
	await user.click(within(dialog).getByText(es ? "Contrato" : "Contract"));
	const region = () =>
		within(dialog).findByRole("region", { name: new RegExp(`^${handle}`) });
	await region();
	const view = within(dialog);
	const noteOf = (name: string | RegExp) => {
		const id = view
			.getByRole("button", { name })
			.getAttribute("aria-describedby");
		return plain(id && document.getElementById(id)?.textContent);
	};
	return {
		...opened,
		view,
		noteOf,
		text: () => plain(dialog.textContent),
		press: async (name: string | RegExp) =>
			user.click(await view.findByRole("button", { name })),
		isOff: (name: string | RegExp) =>
			view.getByRole("button", { name }).getAttribute("aria-disabled") ===
			"true",
		field: (name: string | RegExp) =>
			view.getByRole("textbox", { name }) as HTMLInputElement,
		slider: (name: string | RegExp) =>
			view.getByRole("slider", { name }) as HTMLInputElement,
		year: (name: string) =>
			view.getByRole("radio", { name }) as HTMLInputElement,
	};
}
type Card = Awaited<ReturnType<typeof openCard>>;

/** The same with the form open. */
async function openForm(
	handle: string,
	button: string | RegExp = "Ofrecer",
	seed?: Seed,
	locale?: string,
) {
	const card = await openCard(handle, seed, locale);
	await card.press(button);
	await card.view.findByRole("group", { name: /Años|Years/ });
	// The first quote is here: it can be sent.
	await waitFor(() =>
		expect(
			card.view.getAllByRole("button").at(-1)?.getAttribute("aria-disabled"),
		).not.toBe("true"),
	);
	return card;
}

const FEE = "Para su club";
const SALARY = "Para él, al año";
/** Writes a figure and leaves it: nothing is sent. */
async function write({ user, field }: Card, name: string, text: string) {
	await user.clear(field(name));
	await user.type(field(name), text);
	await user.tab();
}
const figureOf = ({ field }: Card, name: string) => plain(field(name).value);

describe("the first offer", () => {
	test("starts from what he has, with the seasons as blocks", async () => {
		const card = await openForm(OTHER);
		const { text, year, slider, noteOf } = card;
		expect(text()).toContain("Tu oferta");
		expect(text()).toContain("Ronda 1 de 3");
		expect(figureOf(card, FEE)).toMatch(/^0,\d\d M\$$/);
		expect(figureOf(card, SALARY)).toMatch(/^\d{3}\.\d{3} \$$/);
		expect(text()).toMatch(/Normal \d,\d\d M\$ a \d,\d\d M\$/);
		expect(text()).toMatch(/Cláusula \d,\d\d M\$/);
		expect(text()).toMatch(/Ahora \d,\d\d M\$/);
		expect(year("Hasta 2027").checked).toBe(true);
		expect(document.activeElement).toBe(slider(FEE));
		await waitFor(() => expect(noteOf("Ofrecer")).toBe("Responden hoy"));
	});

	test("«Volver» leaves it unsent, and the focus where it was", async () => {
		const { press, view, text } = await openForm(OTHER);
		await press("Volver");
		expect(text()).not.toContain("Tu oferta");
		expect(document.activeElement).toBe(
			view.getByRole("button", { name: "Ofrecer" }),
		);
	});

	test("a figure can be written, whole or in millions", async () => {
		const card = await openForm(OTHER);
		await write(card, SALARY, "300000");
		expect(figureOf(card, SALARY)).toBe("300.000 $");
		await write(card, FEE, "0,25");
		expect(figureOf(card, FEE)).toBe("0,25 M$");
		await write(card, FEE, "nada");
		expect(figureOf(card, FEE)).toBe("0,25 M$");
		// The least the league lets anybody earn.
		await write(card, SALARY, "1");
		expect(figureOf(card, SALARY)).toBe("20.000 $");
	});

	test("the handles move with the keyboard, a step at a time", async () => {
		const card = await openForm(OTHER);
		await write(card, SALARY, "300000");
		fireEvent.keyDown(card.slider(SALARY), { key: "ArrowRight" });
		expect(figureOf(card, SALARY)).toBe("301.000 $");
		fireEvent.keyDown(card.slider(SALARY), { key: "PageUp" });
		expect(figureOf(card, SALARY)).toBe("311.000 $");
		await write(card, FEE, "250000");
		fireEvent.keyDown(card.slider(FEE), { key: "ArrowLeft" });
		expect(figureOf(card, FEE)).toBe("0,24 M$");
		expect(card.slider(FEE).getAttribute("aria-valuetext")).toMatch(
			/^0,24\sM\$$/,
		);
	});

	test("the wheel answers the offer as it moves", async () => {
		const card = await openForm(OTHER);
		const money = () =>
			Number(
				document
					.querySelector('[data-wedge="money"] [data-effect]')
					?.getAttribute("data-effect") ?? 0,
			);
		await write(card, SALARY, "20000");
		await waitFor(() => expect(money()).toBeLessThan(0));
		await write(card, SALARY, "600000");
		await waitFor(() => expect(money()).toBeGreaterThan(0));
	});

	test("reaching his clause pays it", async () => {
		const card = await openForm(OTHER);
		fireEvent.keyDown(card.slider(FEE), { key: "End" });
		await card.view.findByRole("button", { name: "Pagar la cláusula" });
		expect(card.text()).toContain("Pagar su cláusula");
		expect(card.noteOf("Pagar la cláusula")).toBe("Su club no puede negarse");
	});

	test("«Pagar la cláusula» starts there", async () => {
		const card = await openForm(OTHER, "Pagar la cláusula");
		expect(card.text()).toContain("Pagar su cláusula");
		expect(card.text()).toContain(`Cláusula ${figureOf(card, FEE)}`);
	});
});

describe("the user's limits", () => {
	const poor: Seed = (state) => {
		// What another of the user's players earns leaves little for wages.
		const paid = state.contracts.find(({ player }) => player === "forge-mid");
		if (paid) paid.salary += 350_000;
		return {};
	};

	test("past them it cannot be sent, and says by how much", async () => {
		const card = await openForm(OTHER, "Ofrecer", poor);
		await write(card, SALARY, "450000");
		await waitFor(() =>
			expect(card.noteOf("Ofrecer")).toMatch(
				/^Pasas \d,\d\d M\$ del tope de sueldos$/,
			),
		);
		expect(card.isOff("Ofrecer")).toBe(true);
		expect(card.field(SALARY).getAttribute("aria-invalid")).toBe("true");
		expect(card.text()).toMatch(/Tu límite [\d.]+ \$/);
		expect(card.text()).toMatch(/Sueldosfaltan \d,\d\d M\$/);
		await write(card, SALARY, "20000");
		await waitFor(() => expect(card.isOff("Ofrecer")).toBe(false));
		expect(card.field(SALARY).getAttribute("aria-invalid")).toBeNull();
	});

	test("the cap of the league says by how much too", async () => {
		const card = await openForm(OTHER);
		vi.mocked(card.core.query).mockResolvedValueOnce({
			ok: true,
			view: {
				refusal: {
					code: "league-rule",
					params: { rule: "salaryCap", by: 1_200_000 },
				},
				offer: null,
			},
		} as never);
		await write(card, SALARY, "450000");
		await waitFor(() =>
			expect(card.noteOf("Ofrecer")).toBe("Pasas 1,20 M$ del tope de sueldos"),
		);
	});

	test("one beyond the bar is not told", async () => {
		const { text } = await openForm("breakwater sub");
		await waitFor(() => expect(text()).toContain("Fichar"));
		expect(text()).not.toContain("Tu límite");
	});
});

describe("previews (O1)", () => {
	test("ask the core one at a time, and always for the last figure", async () => {
		const card = await openForm(OTHER);
		await waitFor(() => expect(card.noteOf("Ofrecer")).toBe("Responden hoy"));
		const query = vi.mocked(card.core.query);
		const real = query.getMockImplementation() as typeof card.core.query;
		const asked: number[] = [];
		const waiting: (() => void)[] = [];
		query.mockImplementation((async (request: {
			kind: string;
			params: { salary: number };
		}) => {
			if (request.kind === "market.quote") {
				asked.push(request.params.salary);
				await new Promise<void>((done) => waiting.push(done));
			}
			return real(request as never);
		}) as never);
		const start = asked.length;
		for (let i = 0; i < 9; i++)
			fireEvent.keyDown(card.slider(SALARY), { key: "ArrowRight" });
		await waitFor(() => expect(waiting).toHaveLength(1));
		expect(asked).toHaveLength(start + 1);
		await act(async () => waiting.shift()?.());
		await waitFor(() => expect(asked).toHaveLength(start + 2));
		const last = Number(figureOf(card, SALARY).replace(/\D/g, ""));
		expect(asked.at(-1)).toBe(last);
		await act(async () => waiting.shift()?.());
		await waitFor(() => expect(card.isOff("Ofrecer")).toBe(false));
		expect(asked).toHaveLength(start + 2);
	});
});

describe("sending it (O2, O3)", () => {
	const sent = ({ core }: Card) =>
		vi
			.mocked(core.send)
			.mock.calls.filter(([{ kind }]) => kind === "market.offer")
			.map(([{ payload }]) => payload);

	test("Enter takes the figure first and sends it after", async () => {
		const card = await openForm(OTHER);
		const { user, field } = card;
		await user.clear(field(SALARY));
		await user.type(field(SALARY), "300000{Enter}");
		expect(sent(card)).toEqual([]);
		await user.keyboard("{Enter}");
		await waitFor(() => expect(sent(card)).toHaveLength(1));
		expect(sent(card)[0]).toMatchObject({ salary: 300_000, years: 2 });
	});

	test("pressed twice goes once, and the answer is told", async () => {
		const card = await openForm(OTHER);
		await write(card, FEE, "0,9");
		await write(card, SALARY, "20000");
		await waitFor(() => expect(card.isOff("Ofrecer")).toBe(false));
		const button = card.view.getByRole("button", { name: "Ofrecer" });
		fireEvent.click(button);
		fireEvent.click(button);
		await card.view.findByRole("button", { name: "Cambiar la oferta" });
		expect(sent(card)).toHaveLength(1);
		const told = card.view.getByRole("status");
		expect(plain(told.textContent)).toMatch(/breakwater sub pide [\d.]+ \$/);
		expect(document.activeElement).toBe(told);
	});

	test("«Cambiar la oferta» goes on from what he asks for", async () => {
		const card = await openForm(OTHER);
		await write(card, FEE, "0,9");
		await write(card, SALARY, "20000");
		await card.press("Ofrecer");
		const give = await card.view.findByRole("button", { name: /^Darle/ });
		const asked = plain(give.textContent).replace("Darle ", "");
		await card.press("Cambiar la oferta");
		expect(card.text()).toContain("Ronda 2 de 3");
		expect(figureOf(card, SALARY)).toBe(asked);
		expect(card.text()).toContain("Lo vende");
		expect(card.text()).toContain(`Pide${asked}al año`);
		await waitFor(() => expect(card.isOff("Volver a ofrecer")).toBe(false));
		await card.press("Volver a ofrecer");
		await waitFor(() =>
			expect(card.text()).toContain("breakwater sub firma contigo"),
		);
	});

	test("what the core refuses keeps its figures", async () => {
		const card = await openForm(OTHER);
		await write(card, SALARY, "300000");
		vi.mocked(card.core.send).mockResolvedValueOnce({
			ok: false,
			error: { code: "over-budget", params: { by: 1 } },
		} as never);
		await card.press("Ofrecer");
		expect((await card.view.findByRole("alert")).textContent).toBe(
			"Tu presupuesto de fichajes no llega.",
		);
		expect(figureOf(card, SALARY)).toBe("300.000 $");
	});
});

describe("renewing (O5)", () => {
	test("has no fee, nor a season he has signed already", async () => {
		const card = await openForm(OWN, "Renovar");
		expect(card.view.queryByRole("textbox", { name: FEE })).toBeNull();
		expect(card.year("Hasta 2026").disabled).toBe(true);
		await card.user.click(card.year("Hasta 2028"));
		await write(card, SALARY, "1500000");
		await waitFor(() =>
			expect(card.noteOf(/^Renovar por 1\.500\.000\s\$$/)).toBe("Responde hoy"),
		);
		await card.press(/^Renovar por 1\.500\.000\s\$$/);
		await waitFor(() =>
			expect(card.text()).toContain("forge sub firma contigo"),
		);
	});

	test("starts from his request, and meets it", async () => {
		const card = await openForm(OWN, "Renovar", () => ({
			requests: [request({ kind: "renew" })],
		}));
		await write(card, SALARY, "1500000");
		await card.press(/^Renovar por/);
		await waitFor(() =>
			expect(card.text()).toContain("forge sub firma contigo"),
		);
		await waitFor(() => expect(card.text()).not.toContain("Piderenovar"));
	});
});

describe("what else can be done with him", () => {
	test("a free agent thinks about it, and the offer can be taken back", async () => {
		const card = await openCard(OWN);
		await card.press("Rescindir");
		await card.press(/^Rescindir por/);
		await card.press("Ofrecer");
		await card.view.findByRole("group", { name: "Años" });
		expect(card.view.queryByRole("textbox", { name: FEE })).toBeNull();
		await write(card, SALARY, "1200000");
		await waitFor(() =>
			expect(card.noteOf("Ofrecer")).toBe("Elige el próximo día de mercado"),
		);
		await card.press("Ofrecer");
		await card.view.findByRole("button", { name: "Cambiar la oferta" });
		await card.press("Retirar la oferta");
		await waitFor(() =>
			expect(card.text()).toContain("Has retirado tu oferta"),
		);
		expect(
			card.view.queryByRole("button", { name: "Retirar la oferta" }),
		).toBeNull();
	});

	test("the header of the Market tells what a waiting offer holds", async () => {
		const card = await openCard(OWN);
		await card.press("Rescindir");
		await card.press(/^Rescindir por/);
		await card.press("Ofrecer");
		await card.view.findByRole("group", { name: "Años" });
		await write(card, SALARY, "1200000");
		await card.press("Ofrecer");
		await card.view.findByRole("button", { name: "Retirar la oferta" });
		await card.user.keyboard("{Escape}");
		const header = screen.getByRole("region", { name: "Ventana y límites" });
		const told = () => plain(header.textContent);
		await waitFor(() => expect(told()).toContain("1,20 M$ en ofertas"));
		expect(told()).toContain("5 jugadores");
		expect(
			within(header).getByRole("img", {
				name: "Plantilla: 5 de 20, mínimo 5. 1 en ofertas sin respuesta",
			}),
		).toBeTruthy();
	});

	test("goes up for sale and off it", async () => {
		const card = await openCard(OWN);
		await card.press("Poner en venta");
		await waitFor(() =>
			expect(card.text()).toContain("forge sub está en venta"),
		);
		await card.press("Quitar de la venta");
		await waitFor(() =>
			expect(card.text()).toContain("forge sub ya no está en venta"),
		);
	});

	test("is only released once its cost is accepted", async () => {
		const card = await openCard(OWN);
		await card.press("Rescindir");
		const sure = await card.view.findByRole("button", {
			name: /^Rescindir por \d,\d\d\sM\$$/,
		});
		expect(card.noteOf(/^Rescindir por/)).toBe("Se queda libre hoy");
		await card.press("Volver");
		expect(sure.isConnected).toBe(false);
		await card.press("Rescindir");
		await card.press(/^Rescindir por/);
		await waitFor(() =>
			expect(card.text()).toContain("forge sub se queda sin club"),
		);
	});

	test("the season he got by himself is told on his card", async () => {
		const card = await openCard(OWN, () => ({
			extended: [PLAYER] as unknown as NonNullable<SavedMarket["extended"]>,
		}));
		expect(card.text()).toContain(
			"Sigue un año más con el mismo sueldo: era tu único Top",
		);
	});
});

test("in English and in euros", async () => {
	currency.set("eur");
	const card = await openForm(OTHER, "Make an offer", nothing, "en-US");
	const { user, field } = card;
	await user.clear(field("Salary, per year"));
	await user.type(field("Salary, per year"), "300,000{Enter}");
	expect(field("Salary, per year").value).toBe("€300,000");
	await user.keyboard("{Enter}");
	await waitFor(() =>
		expect(
			vi.mocked(card.core.send).mock.calls.at(-1)?.[0].payload,
		).toMatchObject({ salary: 339_000 }),
	);
});
