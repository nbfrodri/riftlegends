import type { CareerFinances } from "@rift-legends/contracts";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { currency } from "../src/renderer/settings/currency";
import { mySeries } from "../src/renderer/settings/my-series";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { withFinances } from "./with-finances";

// Plan 30, U2 (#1612), with the real core and a fictional career: the meeting
// that opens the season tells the two limits of the board, what they are made
// of, and answers «Pedir más» once.

afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	mySeries.set("stop");
	currency.set("usd");
});

const careers = careersCore();

const texts = {
	"es-ES": {
		meeting: "Reunión con la directiva",
		budget: "Presupuesto de la temporada",
		transfers: "Fichajes",
		wages: "Tope de sueldos",
		income: "Ingresos del club",
		ask: "Pedir más",
		denied: "Petición denegada",
		granted: /^Concedido: [\d.]+\s\$$/,
		answer: /^La directiva te da .* que pedías: /,
		none: /^La directiva no te da los 250\.000\s\$ que pedías: te falta reputación\.$/,
		elsewhere: /^Ya pediste más esta temporada, cuando dirigías a /,
		cut: "Recorte por objetivos no cumplidos",
		half: "Mitad de lo que sobró el año pasado",
		capped: "Lo que sobró el año pasado, hasta el máximo",
		close: "Cerrar",
		reputation: "Tu reputación",
		trust: "Confianza de la directiva",
		money: (amount: number) =>
			`${String(amount).replace(/\B(?=(\d{3})+$)/g, ".")} $`,
	},
	"en-US": {
		meeting: "Board meeting",
		budget: "Season budget",
		transfers: "Transfers",
		wages: "Wage cap",
		income: "Club income",
		ask: "Ask for more",
		denied: "Request denied",
		granted: /^Granted: \$[\d,]+$/,
		answer: /^The board gives you .* you asked for: /,
		none: /^The board does not give you the \$250,000 you asked for: you lack reputation\.$/,
		elsewhere: /^You already asked for more this season, when you managed /,
		cut: "Cut for missed objectives",
		half: "Half of what was left last year",
		capped: "Left over from last year, up to the cap",
		close: "Close",
		reputation: "Your reputation",
		trust: "Board trust",
		money: (amount: number) =>
			`$${String(amount).replace(/\B(?=(\d{3})+$)/g, ",")}`,
	},
} as const;
type Locale = keyof typeof texts;
const locales = Object.keys(texts) as Locale[];

/** Opens the meeting that starts the season and gives its budget. */
async function meet(
	locale: Locale,
	change: (view: CareerFinances) => CareerFinances = (view) => view,
) {
	const says = texts[locale];
	careers.create({ name: "Forge 2026" });
	const opened = await openCareer(careers, locale);
	let view: CareerFinances | undefined;
	withFinances(opened, (real) => {
		view = change(real);
		return view;
	});
	await opened.next();
	const dialog = await screen.findByRole("dialog", { name: says.meeting });
	const budget = within(
		within(dialog).getByRole("region", { name: says.budget }),
	);
	if (!view) throw new Error("the meeting asked for no budget");
	return { ...opened, says, dialog, budget, view };
}

const group = (
	budget: Awaited<ReturnType<typeof meet>>["budget"],
	name: string,
) => budget.getByRole("group", { name });
const plain = (element: Element | null) =>
	element?.textContent?.replace(/\u00a0|\u202f/g, " ");

describe.each(locales)("the budget in the meeting in %s (U2)", (locale) => {
	test("tells the two limits and the income, with what each is made of", async () => {
		const { says, budget, view } = await meet(locale);
		for (const [name, { value, parts }] of [
			[says.transfers, view.transferBudget],
			[says.wages, view.wageCap],
			[says.income, view.income],
		] as const) {
			const card = group(budget, name);
			expect(plain(card)).toContain(says.money(value));
			// Only what counted has a line.
			const amounts = Object.values(parts).filter((part) => part !== 0);
			expect(
				within(card)
					.getAllByRole("definition")
					.map((line) => plain(line)),
			).toEqual(amounts.map((part) => says.money(part)));
		}
	});

	test("answers «Pedir más» once, in the button and in a sentence with its reasons", async () => {
		const { says, budget, user, core, view } = await meet(locale);
		await user.click(budget.getByRole("button", { name: says.ask }));
		const answer = await budget.findByText(says.answer);
		expect(budget.getByRole("status").contains(answer)).toBe(true);
		await waitFor(() => expect(document.activeElement).toBe(answer));
		const button = budget.getByRole("button", { name: says.granted });
		expect(
			button.getAttribute("aria-disabled") ?? button.hasAttribute("disabled"),
		).toBeTruthy();
		expect(budget.queryByRole("button", { name: says.ask })).toBeNull();
		expect(budget.getByRole("meter", { name: says.reputation })).toBeTruthy();
		expect(budget.getByRole("meter", { name: says.trust })).toBeTruthy();
		const sent = core.send.mock.calls.filter(
			([command]) => command.kind === "finance.askMore",
		);
		expect(sent).toHaveLength(1);
		const [, amount] = /(\d[\d.,]*)/.exec(button.textContent ?? "") ?? [];
		const granted = Number(amount?.replace(/[.,]/g, ""));
		await waitFor(() =>
			expect(plain(group(budget, says.transfers))).toContain(
				says.money(view.transferBudget.value + granted),
			),
		);
	});

	test("says why the board turned it down, and shows a cut without a sign", async () => {
		const { says, budget } = await meet(locale, (view) => ({
			...view,
			transferBudget: {
				value: 500_000,
				parts: {
					base: 1_000_000,
					objectives: -500_000,
					carryover: 0,
					granted: 0,
				},
			},
			request: {
				team: view.team,
				asked: 250_000,
				granted: 0,
				reason: "reputation",
				reputation: 1000,
				trust: 5000,
			},
			canAsk: null,
		}));
		expect(budget.getByText(says.none)).toBeTruthy();
		expect(budget.getByRole("button", { name: says.denied })).toBeTruthy();
		expect(
			budget.getByText(says.cut).nextElementSibling?.textContent,
		).not.toMatch(/[-−+]/);
	});

	test.each([
		{ carryover: 250_000, line: "half", other: "capped" },
		{ carryover: 500_000, line: "capped", other: "half" },
	] as const)(
		"names a carry-over of $carryover on a 500,000 year as $line",
		async ({ carryover, line, other }) => {
			const { says, budget } = await meet(locale, (view) => ({
				...view,
				transferBudget: {
					value: 500_000 + carryover,
					parts: {
						base: 1_000_000,
						objectives: -500_000,
						carryover,
						granted: 0,
					},
				},
			}));
			expect(budget.getByText(says[line])).toBeTruthy();
			expect(budget.queryByText(says[other])).toBeNull();
		},
	);

	test("of a club the user came to says that they already asked at another", async () => {
		const { says, budget } = await meet(locale, (view) => ({
			...view,
			request: {
				team: "shoal",
				asked: 250_000,
				granted: 250_000,
				reason: "trusted",
				reputation: 9000,
				trust: 9000,
			},
			canAsk: null,
		}));
		expect(budget.getByText(says.elsewhere)).toBeTruthy();
		expect(budget.queryByRole("button")).toBeNull();
		expect(budget.queryByText(says.answer)).toBeNull();
	});
});

test("in green what adds to a limit, in red what cuts it, the rest plain", async () => {
	const { budget, says } = await meet("es-ES", (view) => ({
		...view,
		transferBudget: {
			value: 1_000_000,
			parts: {
				base: 1_000_000,
				objectives: -500_000,
				carryover: 250_000,
				granted: 250_000,
			},
		},
	}));
	const amounts = within(group(budget, says.transfers)).getAllByRole(
		"definition",
	);
	expect(
		amounts.map(({ classList }) =>
			["text-good", "text-bad"].filter((tone) => classList.contains(tone)),
		),
	).toEqual([[], ["text-bad"], ["text-good"], ["text-good"]]);
});

test("the two limits are in green and the club's income is plain", async () => {
	const { budget, says } = await meet("es-ES", (view) => view);
	const isGreen = (name: string) =>
		group(budget, name).querySelector("b")?.classList.contains("text-good");
	expect([says.transfers, says.wages, says.income].map(isGreen)).toEqual([
		true,
		true,
		false,
	]);
});

test("in the middle of a season it has the numbers and no request", async () => {
	const { budget, says } = await meet("es-ES", (view) => ({
		...view,
		canAsk: null,
	}));
	expect(group(budget, says.transfers)).toBeTruthy();
	expect(budget.queryByRole("button")).toBeNull();
	expect(budget.queryByRole("status")?.textContent ?? "").toBe("");
});

test("the meeting waits for the answer before it can be closed", async () => {
	const { budget, says, user, core, dialog } = await meet("es-ES");
	const send = core.send.getMockImplementation();
	if (!send) throw new Error("no send");
	let answer = () => {};
	core.send.mockImplementationOnce(async (command) => {
		await new Promise<void>((resolve) => {
			answer = resolve;
		});
		return send(command);
	});
	await user.click(budget.getByRole("button", { name: says.ask }));
	await user.click(within(dialog).getByRole("button", { name: says.close }));
	expect(screen.getByRole("dialog", { name: says.meeting })).toBe(dialog);
	answer();
	await budget.findByText(says.answer);
	await user.click(within(dialog).getByRole("button", { name: says.close }));
	expect(screen.queryByRole("dialog")).toBeNull();
});

test("a request that fails keeps the focus on its button", async () => {
	const { budget, says, user, core } = await meet("es-ES");
	let answer = () => {};
	core.send.mockImplementationOnce(async () => {
		await new Promise<void>((resolve) => {
			answer = resolve;
		});
		return { ok: false, error: { code: "internal-error" } } as never;
	});
	const button = budget.getByRole("button", { name: says.ask });
	await user.click(button);
	// A natively disabled button loses the focus in the browser.
	await waitFor(() =>
		expect(button.getAttribute("aria-disabled")).toBe("true"),
	);
	expect(button.hasAttribute("disabled")).toBe(false);
	answer();
	await waitFor(() =>
		expect(button.getAttribute("aria-disabled")).not.toBe("true"),
	);
	expect(document.activeElement).toBe(button);
});

// #1970: the same meeting with euros chosen in Settings.
describe("in euros, at 1 € = 1.13 $", () => {
	const euros = (dollars: number) => Math.round(dollars / 1.13);
	const spanish = (amount: number) =>
		texts["es-ES"].money(amount).replace("$", "€");
	/** The figures of a card: its total, then what each part adds or takes. */
	const figures = (card: HTMLElement) => {
		const read = (element: Element | null) => {
			const text = plain(element) ?? "";
			expect(text).toMatch(/^[\d.]+ €$/);
			return Number(text.replace(/\D/g, ""));
		};
		return {
			total: read(card.querySelector("b")),
			parts: within(card)
				.getAllByRole("definition")
				.map(
					(line) => read(line) * (line.classList.contains("text-bad") ? -1 : 1),
				),
		};
	};
	const sum = (amounts: number[]) =>
		amounts.reduce((total, amount) => total + amount, 0);

	beforeEach(() => currency.set("eur"));

	test("every total is converted and its parts add up to it", async () => {
		const { says, budget, view } = await meet("es-ES", (real) => ({
			...real,
			// Rounded one by one, these parts are a euro away from their total.
			transferBudget: {
				value: 946_292,
				parts: {
					base: 1_057_932,
					objectives: -528_966,
					carryover: 260_796,
					granted: 156_530,
				},
			},
		}));
		for (const [name, value] of [
			[says.transfers, view.transferBudget.value],
			[says.wages, view.wageCap.value],
			[says.income, view.income.value],
		] as const) {
			const { total, parts } = figures(group(budget, name));
			expect(total).toBe(euros(value));
			expect(sum(parts)).toBe(total);
		}
	});

	test("the answer says the same figures as its button and the breakdown", async () => {
		const asked = 324_033;
		const granted = 162_016;
		const { says, budget } = await meet("es-ES", (view) => ({
			...view,
			transferBudget: {
				value: 1_296_132 + 250_004 + granted,
				parts: {
					base: 1_296_132,
					objectives: 0,
					carryover: 250_004,
					granted,
				},
			},
			request: {
				team: view.team,
				asked,
				granted,
				reason: "reputation",
				reputation: 2431,
				trust: 10_000,
			},
			canAsk: null,
		}));
		expect(plain(budget.getByRole("status"))).toContain(
			`te da ${spanish(euros(granted))} de los ${spanish(euros(asked))} que`,
		);
		expect(plain(budget.getByRole("button", { name: /^Concedido: / }))).toBe(
			`Concedido: ${spanish(euros(granted))}`,
		);
		const { total, parts } = figures(group(budget, says.transfers));
		expect(parts.at(-1)).toBe(euros(granted));
		expect(sum(parts)).toBe(total);
	});

	test("asking for more asks and gets the same dollars", async () => {
		const answered = async (shown: "usd" | "eur") => {
			currency.set(shown);
			const { says, budget, user, core } = await meet("es-ES");
			await user.click(budget.getByRole("button", { name: says.ask }));
			await budget.findByText(says.answer);
			const calls = core.send.mock.calls.flatMap(([{ kind, payload }], i) =>
				kind === "finance.askMore"
					? [{ payload, result: core.send.mock.results[i]?.value }]
					: [],
			);
			cleanup();
			expect(calls).toHaveLength(1);
			const result = await calls[0]?.result;
			return { payload: calls[0]?.payload, facts: result.facts };
		};
		const inDollars = await answered("usd");
		expect(inDollars.facts).toContainEqual(
			expect.objectContaining({ type: "finance.requestResolved" }),
		);
		expect(await answered("eur")).toEqual(inDollars);
	});

	test("a change of currency redraws the open meeting", async () => {
		const { says, budget, view } = await meet("es-ES");
		act(() => currency.set("usd"));
		expect(plain(group(budget, says.wages))).toContain(
			says.money(view.wageCap.value),
		);
		act(() => currency.set("eur"));
		expect(figures(group(budget, says.wages)).total).toBe(
			euros(view.wageCap.value),
		);
	});

	test("the symbol goes where the language puts it", async () => {
		const { says, budget, view } = await meet("en-US");
		expect(plain(group(budget, says.wages))).toContain(
			says.money(euros(view.wageCap.value)).replace("$", "€"),
		);
	});
});

describe("«Reunión con la directiva» on Inicio while «Pedir más» is open", {
	timeout: 60_000,
}, () => {
	const { meeting, ask, close } = texts["es-ES"];
	const board = async () =>
		within(await screen.findByRole("region", { name: "La directiva" }));
	const offered = async () =>
		(await board()).queryByRole("button", { name: meeting });

	test("opens the meeting again, takes the focus back and goes once asked", async () => {
		const { user, dialog, sidebar } = await meet("es-ES");
		await user.click(within(dialog).getByRole("button", { name: close }));
		const button = await (await board()).findByRole("button", {
			name: meeting,
		});

		await user.click(button);
		const again = await screen.findByRole("dialog", { name: meeting });
		await user.click(within(again).getByRole("button", { name: close }));
		expect(document.activeElement).toBe(button);

		await user.click(button);
		const last = within(await screen.findByRole("dialog", { name: meeting }));
		await user.click(await last.findByRole("button", { name: ask }));
		await last.findByText(texts["es-ES"].answer);
		await user.click(last.getByRole("button", { name: close }));
		await waitFor(async () => expect(await offered()).toBeNull());
		expect(document.activeElement).toBe(
			sidebar.getByRole("button", { name: "Continuar" }),
		);
	});

	test("goes once the season starts", async () => {
		const { user, dialog, sidebar } = await meet("es-ES");
		await user.click(within(dialog).getByRole("button", { name: close }));
		await (await board()).findByRole("button", { name: meeting });

		await user.click(sidebar.getByRole("button", { name: "Continuar" }));
		const series = await screen.findByRole(
			"dialog",
			{ name: /^Tu serie contra / },
			{ timeout: 30_000 },
		);
		await user.click(
			within(series).getByRole("button", { name: "Que lo juegue el coach" }),
		);
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		await user.click(await sidebar.findByRole("button", { name: "Inicio" }));
		await waitFor(async () => expect(await offered()).toBeNull());
	});
});

test("a decision has its line in the limit it moves this season (#2090)", async () => {
	const { budget, says } = await meet("es-ES", (view) => ({
		...view,
		adjusted: [0, 1].map((later) => ({
			...{ dilemma: `d${later}`, situation: "board-challenge" },
			...{ kind: "transfers", season: view.season + later, amount: -104_000 },
		})) as never,
	}));
	const terms = within(group(budget, says.transfers))
		.getAllByRole("term")
		.map(plain);
	expect(terms.filter((term) => term === "El reto")).toHaveLength(1);
	expect(plain(group(budget, says.transfers))).toContain("El reto−104.000 $");
	expect(plain(group(budget, says.wages))).not.toContain("El reto");
});
