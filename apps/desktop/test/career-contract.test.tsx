import type { QueryViews, Residency } from "@rift-legends/contracts";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { currency } from "../src/renderer/settings/currency";
import {
	openMarket,
	plain,
	range,
	rowOf,
	type Setup,
	until,
} from "./open-market";

// The contract in a player's card (plan 17, F1 to F3; #1885), with the real
// core: Kilnara is the user's, Tidewren another club's.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	currency.set("usd");
	setViewportHeight(720);
});

type Outlook = NonNullable<QueryViews["market.outlook"]>;
type Reason = Outlook["reasons"][number];
const reasons =
	(changes: Partial<Record<Reason["factor"], Partial<Reason>>>) =>
	(view: Outlook): Outlook => ({
		...view,
		reasons: view.reasons.map((reason) => ({
			...reason,
			effect: 0,
			weight: 1,
			estimated: false,
			...changes[reason.factor],
		})),
	});
const actions =
	(changes: Partial<Outlook["actions"]>) =>
	(view: Outlook): Outlook => ({
		...view,
		actions: { ...view.actions, ...changes },
	});
const refused = (code: string, params = {}) => ({
	refusal: { code, params } as never,
});
const closed: Setup["overview"] = (view) => ({
	...view,
	window: { status: "closed", opens: 63 },
});

async function openContract(handle: string, setup: Setup = {}) {
	const { user } = await openMarket(setup);
	const es = setup.locale !== "en-US";
	await user.click(rowOf(handle));
	const dialog = await screen.findByRole("dialog");
	const card = within(dialog);
	await user.click(card.getByText(es ? "Contrato" : "Contract"));
	const view = await card.findByRole("region", {
		name: new RegExp(es ? `^${handle}` : handle),
	});
	return {
		user,
		card,
		view: within(view),
		text: () => plain(view.textContent),
		wheel: () => within(view).getByRole("slider"),
		wedge: (factor: string) =>
			view.querySelector(`[data-wedge="${factor}"]`) as Element,
		hub: () => plain(view.querySelector('[data-slot="hub"]')?.textContent),
		/** What the button of an action says under it. */
		state: (name: string) => {
			const id = within(view)
				.getByRole("button", { name })
				.getAttribute("aria-describedby");
			return plain(id && document.getElementById(id)?.textContent);
		},
		isOff: (name: string) =>
			within(view)
				.getByRole("button", { name })
				.getAttribute("aria-disabled") === "true",
	};
}

describe("the wheel of what he minds", () => {
	test("has the six reasons, wider the more he minds them", async () => {
		const { wedge } = await openContract("Tidewren", {
			outlook: reasons({ loyalty: { weight: 2, effect: -2 } }),
		});
		const share = (factor: string) =>
			Number(wedge(factor).getAttribute("data-share"));
		for (const factor of ["money", "ambition", "minutes", "home", "stability"])
			expect(share(factor)).toBe(1);
		expect(share("loyalty")).toBe(2);
	});

	test("in favour goes out in green and against goes in in red", async () => {
		const { wedge } = await openContract("Tidewren", {
			outlook: reasons({ ambition: { effect: 3 }, home: { effect: -1 } }),
		});
		const fill = (factor: string) =>
			wedge(factor).querySelector("[data-effect]")?.getAttribute("fill");
		expect(fill("ambition")).toBe("var(--color-good)");
		expect(fill("home")).toBe("var(--color-bad)");
		expect(fill("money")).toBeUndefined();
	});

	test("the mouse says in the hub which way and how much, and why beside it", async () => {
		const { user, wedge, hub, view, text } = await openContract("Tidewren", {
			outlook: (view) => ({
				...reasons({ ambition: { effect: -2, weight: 2 } })(view),
				here: { ...view.here, teamLevel: 74, goal: null },
				now: view.now && { ...view.now, teamLevel: 82, goal: "title" },
			}),
			players: { "shoal-mid": { personality: "ambitious" } },
		});
		expect(hub()).toBe("Ambicioso");
		fireEvent.pointerOver(wedge("ambition"));
		expect(text()).toContain("Cobra al año");
		await user.hover(wedge("ambition"));
		expect(hub()).toBe("En contrabastante");
		expect(view.getByRole("heading", { name: "Ganar" })).toBeTruthy();
		expect(text()).toContain("aspira a más que");
		expect(text()).toContain("82");
		expect(text()).toContain("74");
		expect(text()).toContain("Aspira al título");
		expect(text()).toContain("Es ambicioso: esto le importa el doble.");
		// The contract gives its place to the detail.
		expect(text()).not.toContain("Cobra al año");
		await user.unhover(wedge("ambition"));
		expect(hub()).toBe("Ambicioso");
	});

	type Goal = Outlook["here"]["goal"];
	const clubs =
		(effect: number, here: [number, Goal], now: [number, Goal]) =>
		(view: Outlook): Outlook => ({
			...reasons({ ambition: { effect } })(view),
			here: { ...view.here, teamLevel: here[0], goal: here[1] },
			now: view.now && { ...view.now, teamLevel: now[0], goal: now[1] },
		});
	test.each([
		[
			"after the same",
			clubs(-1, [86, "title"], [91, "title"]),
			"Shoal tiene más nivel que Forge.",
		],
		[
			"his after more",
			clubs(-2, [80, "international"], [82, "title"]),
			"Shoal aspira a más que Forge.",
		],
		[
			"the user's after more",
			clubs(1, [82, "international"], [82, null]),
			"Forge aspira a más que Shoal.",
		],
		[
			"the better after less",
			clubs(1, [90, null], [82, "international"]),
			"Forge tiene más nivel que Shoal.",
		],
		[
			"the better, his, after less",
			clubs(-1, [82, "title"], [91, "international"]),
			"Shoal tiene más nivel que Forge.",
		],
		[
			"as good, after different things",
			clubs(0, [87, null], [82, "international"]),
			"En conjunto, los dos equipos le atraen igual.",
		],
		[
			"just the same",
			clubs(0, [82, "title"], [82, "title"]),
			"Los dos equipos aspiran a lo mismo.",
		],
	])("winning with two clubs: %s", async (_, outlook, why) => {
		const { user, wedge, text } = await openContract("Tidewren", { outlook });
		await user.hover(wedge("ambition"));
		expect(text()).toContain(why);
	});

	test("the arrows go round it and tell each reason whole", async () => {
		const { user, wheel, hub } = await openContract("Tidewren", {
			outlook: reasons({
				money: { effect: 1, estimated: true },
				ambition: { effect: -3 },
			}),
		});
		const said = () => plain(wheel().getAttribute("aria-valuetext"));
		wheel().focus();
		expect(said()).toMatch(/^Dinero: a favor, un poco \(estimado\)\. /);
		await user.keyboard("{ArrowRight}");
		expect(said()).toMatch(/^Ganar: en contra, mucho\. /);
		expect(hub()).toBe("En contramucho");
		await user.keyboard("{Escape}");
		expect(hub()).not.toContain("En contra");
		expect(screen.getByRole("dialog")).toBeTruthy();
	});

	test("an estimate has its mark on the wheel and its reason in the detail", async () => {
		const { user, wedge, text } = await openContract("Tidewren", {
			outlook: reasons({ loyalty: { effect: -1, estimated: true } }),
		});
		expect(wedge("loyalty").textContent).toContain("Su club*");
		expect(wedge("home").textContent).not.toContain("*");
		await user.hover(wedge("loyalty"));
		expect(text()).toContain("* Estimado: no sabes cómo le trata su club.");
	});

	test.each([
		["es-ES", 13, 5, "Lleva 13 temporadas en Shoal. Para su apego cuentan 5."],
		["es-ES", 4, 4, "Lleva 4 temporadas en Shoal."],
		["en-US", 13, 5, "13 seasons at Shoal. 5 count for the attachment."],
	] as const)(
		"%s: his seasons at the club are all told, and how many count (%i)",
		async (locale, seasons, countedSeasons, why) => {
			const { user, wedge, view, text } = await openContract("Tidewren", {
				locale,
				outlook: (view) => ({
					...reasons({ loyalty: { effect: -2 } })(view),
					now: view.now && { ...view.now, seasons, countedSeasons },
				}),
			});
			await user.hover(wedge("loyalty"));
			expect(view.getByText(why)).toBeTruthy();
			expect(/cuentan|count for/.test(text())).toBe(seasons > countedSeasons);
		},
	);

	test("without a contract, what is not on record is only his age", async () => {
		const { user, wedge, text } = await openContract("Tidewren", {
			free: ["shoal-mid"],
			players: { "shoal-mid": { status: "free", contract: null, price: null } },
			outlook: (view) => ({
				...reasons({ stability: { estimated: true } })(view),
				now: null,
			}),
		});
		await user.hover(wedge("stability"));
		expect(text()).toContain("* Estimado: su edad no consta.");
	});

	test("what kind of person he is, is said too, and when it is a guess", async () => {
		const loyal = { "shoal-mid": { personality: "loyal" as const } };
		const known = await openContract("Tidewren", { players: loyal });
		expect(known.view.getByText("Personalidad: Leal")).toBeTruthy();
		expect(known.hub()).toBe("Leal");
		cleanup();
		const guess = await openContract("Tidewren", {
			players: loyal,
			guessed: ["shoal-mid"],
		});
		expect(guess.view.getByText("Personalidad: Leal (estimado)")).toBeTruthy();
		await guess.user.hover(guess.view.getByText("Leal*"));
		expect((await screen.findByRole("tooltip")).textContent).toBe(
			"No consta en la fuente, es una estimación",
		);
	});

	test.each([
		["Tidewren", 95, "Sería el mejor de su posición en tu equipo."],
		["Tidewren", 10, "Kilnara tiene más nivel en su posición."],
		["Kilnara", 95, "Es el mejor de su posición en tu equipo."],
		["Kilnara", 10, "Tidewren tiene más nivel en su posición."],
	])("playing is about his level: %s with %i", async (handle, level, why) => {
		const [id, rival] =
			handle === "Kilnara"
				? ["forge-mid", "shoal-mid"]
				: ["shoal-mid", "forge-mid"];
		const { user, wedge, text, view } = await openContract(handle, {
			levels: { [id as string]: level, [rival as string]: 50 },
			outlook: (view) => ({
				...view,
				here: { ...view.here, rival: rival as never },
			}),
		});
		const said = within(view.getByRole("list")).getByText(/^Jugar/);
		expect(said.textContent).toContain(why);
		await user.hover(wedge("minutes"));
		expect(text().split(why)).toHaveLength(3);
		expect(text()).not.toMatch(/titular|suplente/);
	});

	test.each([true, false])(
		"what matters twice is a guess with his personality: %s",
		async (guess) => {
			const { user, wedge, view, text } = await openContract("Tidewren", {
				players: { "shoal-mid": { personality: "loyal" } },
				guessed: guess ? ["shoal-mid"] : [],
				outlook: reasons({ loyalty: { weight: 2 } }),
			});
			const double = "Es leal: esto le importa el doble";
			const said = guess ? `${double} (estimado).` : `${double}.`;
			const listed = within(view.getByRole("list")).getByText(/^Su club/);
			expect(listed.textContent).toContain(said);
			await user.hover(wedge("loyalty"));
			expect(view.getByText(guess ? `${double}.*` : `${double}.`)).toBeTruthy();
			const why = "* Estimado: su personalidad no consta.";
			expect(text().includes(why)).toBe(guess);
		},
	);

	test("the money has those who earn most like him", async () => {
		const pay = (salary: number) => ({
			contract: { salary, untilSeason: 2027, buyout: null, estimated: [] },
		});
		const { user, wedge, view } = await openContract("Tidewren", {
			players: {
				"forge-mid": pay(900_000),
				"shoal-mid": pay(500_000),
				"breakwater-mid": pay(400_000),
				"sunspoke-mid": pay(100_000),
			},
		});
		await user.hover(wedge("money"));
		const list = view.getByRole("list", {
			name: "Sueldos de los Mid de LCK",
		});
		expect(
			within(list)
				.getAllByRole("listitem")
				.map((item) => plain(item.textContent)),
		).toEqual([
			expect.stringMatching(/^1\.º.*Kilnara.*0,90 M\$/),
			expect.stringMatching(/^2\.º.*Tidewren.*0,50 M\$/),
			expect.stringMatching(/^3\.º.*Quaybo.*0,40 M\$/),
		]);
	});

	test("the only one of his position in the league has no list", async () => {
		const free = ["forge-mid", "breakwater-mid", "sunspoke-mid"];
		const { user, wedge, view } = await openContract("Tidewren", { free });
		await user.hover(wedge("money"));
		expect(view.queryByRole("list", { name: /^Sueldos/ })).toBeNull();
	});
});

describe("the contract (F1)", () => {
	test("another club's: wage, end, price, clause and what the user has", async () => {
		const { text, view } = await openContract("Tidewren", {
			overview: (view) => ({
				...view,
				window: { status: "open", closes: 200 },
				limits: { ...view.limits, transfers: 3_100_000 },
			}),
			players: {
				"shoal-mid": {
					contract: {
						salary: 1_310_000,
						untilSeason: 2027,
						buyout: 5_610_000,
						estimated: ["salary"],
					},
					price: { min: 3_200_000, max: 4_500_000 },
				},
			},
		});
		expect(text()).toContain("1,31 M$");
		expect(view.getByText("1,31 M$").parentElement?.textContent).toContain(
			"(estimado)",
		);
		expect(text()).toContain("Su club pide");
		expect(text()).toContain("entre 3,2 y 4,5 millones de dólares");
		expect(text()).toContain("Cláusula");
		expect(text()).toContain("5,61 M$");
		expect(
			plain(
				view
					.getByRole("img", { name: /^Lo normal por él/ })
					.getAttribute("aria-label"),
			),
		).toBe(
			"Lo normal por él: entre 3,2 y 4,5 millones de dólares. Cláusula: 5,61 M$. Es lo que suele pagarse por alguien con su contrato, estimado.",
		);
		expect(text()).toContain("Tienes 3,10 M$ para fichar");
		expect(text()).not.toContain("Acaba este año");
		expect(text()).toContain("Hasta 2027");
	});

	test("one that ends says so", async () => {
		const { text } = await openContract("Tidewren", {
			players: { "shoal-mid": until(2026) },
		});
		expect(text()).toContain("Acaba este año");
	});

	test.each([
		[2027, "Hasta 2027 (estimado)"],
		[2026, "Acaba este año (estimado)"],
	])(
		"an end in %i that nobody published is said and explained",
		async (year, said) => {
			const { user, view, text } = await openContract("Tidewren", {
				players: {
					"shoal-mid": {
						contract: {
							salary: 100_000,
							untilSeason: year,
							buyout: null,
							estimated: ["untilSeason"],
						},
					},
				},
			});
			expect(text()).toContain(said);
			await user.hover(view.getByText(`${year}*`));
			expect((await screen.findByRole("tooltip")).textContent).toBe(
				"No consta en la fuente, es una estimación",
			);
		},
	);

	test.each([
		["open", { status: "open", closes: 200 }, null, true],
		["closed", { status: "closed", opens: 63 }, null, false],
		["locked by a tournament", { status: "open", closes: 200 }, "msi", false],
	] as const)(
		"the money is green only if it buys: %s",
		async (_, window, lockedBy, green) => {
			const { view } = await openContract("Tidewren", {
				overview: (view) => ({
					...view,
					window,
					lockedBy: lockedBy as typeof view.lockedBy,
					limits: { ...view.limits, transfers: 3_100_000 },
				}),
			});
			const amount = view.getByText((text) => plain(text) === "3,10 M$");
			expect(amount.classList.contains("text-good")).toBe(green);
		},
	);

	test("the user's own: what they can ask, and nothing to sign with", async () => {
		const { text } = await openContract("Kilnara", {
			players: { "forge-mid": { price: { min: 900_000, max: 1_400_000 } } },
		});
		expect(text()).toContain("Puedes pedir");
		expect(text()).not.toContain("Su club pide");
		expect(text()).not.toContain("para fichar");
	});

	test("without a clause there is none on screen", async () => {
		const { view, text } = await openContract("Tidewren", {
			players: {
				"shoal-mid": {
					...until(2027),
					price: { min: 900_000, max: 1_400_000 },
				},
			},
			outlook: actions({ clause: null }),
		});
		expect(view.queryByText("Cláusula")).toBeNull();
		expect(text()).toContain("Su club pide");
	});

	test("a free agent has only his wage to pay", async () => {
		const { text, view, hub, user, wedge } = await openContract("Tidewren", {
			free: ["shoal-mid"],
			players: {
				"shoal-mid": {
					status: "free",
					contract: null,
					price: null,
					personality: "loyal",
				},
			},
			outlook: (view) => ({
				...reasons({ ambition: { effect: 2 } })(view),
				now: null,
				actions: {
					offer: { refusal: null },
					clause: null,
					renew: null,
					sell: null,
					release: null,
				},
			}),
		});
		expect(text()).toContain("Sin traspaso");
		expect(text()).toMatch(/Tienes \d,\d\d M\$ para sueldos/);
		expect(view.queryByText("Cobra al año")).toBeNull();
		expect(hub()).toBe("Leal");
		await user.hover(wedge("money"));
		expect(hub()).toBe("Depende");
		expect(text()).toContain("Depende de lo que le ofrezcas.");
	});

	const slots = (
		starters: number,
		importSlot: Outlook["importSlot"],
		offer: Outlook["actions"]["offer"] = { refusal: null },
	): Setup => ({
		overview: (view) => ({ ...view, imports: { starters, max: 2 } }),
		outlook: (view) => ({
			...view,
			importSlot,
			actions: { ...view.actions, offer },
		}),
	});
	const third = refused("league-rule", { rule: "importSlots", by: 1 });
	const would = (used: number) =>
		`Ocuparía plaza de importado: usas ${used} de 2`;
	const REPLACES = "Ocuparía la plaza de otro importado";
	test.each([
		["with room", slots(1, "takes"), would(1), false],
		["one too many", slots(2, "takes", third), would(2), true],
		[
			"none left, but refused by something else",
			slots(2, "takes", refused("window-closed")),
			would(2),
			false,
		],
		["instead of another import", slots(2, "replaces"), REPLACES, false],
	])("the import slot he would take: %s", async (_, setup, told, warns) => {
		const { view } = await openContract("Tidewren", setup);
		expect(view.getByText(told).classList.contains("text-warn")).toBe(warns);
		if (told === REPLACES) expect(view.queryByText(/usas/)).toBeNull();
	});

	test("nothing of the slots if he takes none", async () => {
		const { view } = await openContract("Tidewren", slots(2, null));
		expect(view.queryByText(/plaza/)).toBeNull();
	});

	const residency = (now: Residency): Setup => ({
		players: { "shoal-mid": { residency: now } },
	});
	test.each([
		["es-ES", { status: "local" }, "Local", /es de tu región/],
		[
			"es-ES",
			{ status: "resident", since: null },
			"Residente",
			/empezó la carrera en otra liga de tu región/,
		],
		[
			"es-ES",
			{ status: "resident", since: 2029 },
			"Residente desde 2029*",
			/Lo pierde si se va a otra región o pasa una temporada entera sin club\. Es una estimación/,
		],
		[
			"es-ES",
			{ status: "import", seasonsLeft: 2 },
			"Importado: le faltan 2 temporadas*",
			/Con 4 temporadas completas seguidas .* Es una estimación/,
		],
		[
			"es-ES",
			{ status: "import", seasonsLeft: 1 },
			"Importado: le falta 1 temporada*",
			/^Residencia: Importado: le falta 1 temporada\./,
		],
		["en-US", { status: "local" }, "Local", /from your region/],
		[
			"en-US",
			{ status: "resident", since: 2029 },
			"Resident since 2029*",
			/It is an estimate/,
		],
		[
			"en-US",
			{ status: "import", seasonsLeft: 2 },
			"Import: 2 seasons to go*",
			/4 full seasons in a row/,
		],
	] as const)(
		"in %s, what he is in the league: %j",
		async (locale, now, text, why) => {
			const { view } = await openContract("Tidewren", {
				locale,
				...residency(now),
			});
			const line = view.getByRole("img", { name: /^(Residencia|Residency): / });
			expect(line.textContent).toBe(text);
			expect(line.getAttribute("aria-label")).toMatch(why);
		},
	);

	test("his residency is told to whoever has a club only", async () => {
		const { view } = await openContract("Tidewren", {
			...residency({ status: "import", seasonsLeft: 2 }),
			overview: () => null,
			outlook: () => null,
		});
		expect(view.queryByRole("img", { name: /^Residencia/ })).toBeNull();
	});

	test("in euros and in English", async () => {
		currency.set("eur");
		const { text, state } = await openContract("Tidewren", {
			locale: "en-US",
			players: {
				"shoal-mid": {
					...range(1, 2),
					contract: {
						salary: 1_130_000,
						untilSeason: 2027,
						buyout: 2_260_000,
						estimated: [],
					},
					price: { min: 1_130_000, max: 1_695_000 },
				},
			},
			outlook: actions({ clause: refused("over-budget", { by: 1_130_000 }) }),
		});
		expect(text()).toContain("€1.00M");
		expect(text()).toContain("between 1 and 1.5 million euros");
		expect(text()).toContain("€2.00M");
		expect(state("Pay the buyout")).toContain("You are €1.00M short");
	});
});

describe("what can be done (F2, F3)", () => {
	test("each thing is a button, off with its reason and still in reach", async () => {
		const { isOff, state, user } = await openContract("Tidewren", {
			outlook: actions({
				offer: { refusal: null },
				clause: refused("over-budget", { by: 2_510_000 }),
			}),
		});
		expect(isOff("Ofrecer")).toBe(false);
		expect(isOff("Pagar la cláusula")).toBe(true);
		await user.tab();
		while (document.activeElement?.textContent !== "Pagar la cláusula")
			await user.tab();
		expect(state("Pagar la cláusula")).toBe("Te faltan 2,51 M$");
	});

	test("another club's: signing him and his clause", async () => {
		const { state } = await openContract("Tidewren", {
			overview: (view) => ({
				...view,
				window: { status: "open", closes: 200 },
			}),
			outlook: actions({
				offer: { refusal: null },
				clause: refused("over-budget", { by: 2_510_000 }),
			}),
		});
		expect(state("Ofrecer")).toBe("Mercado abierto hasta el 20 de julio");
		expect(state("Pagar la cláusula")).toBe("Te faltan 2,51 M$");
	});

	test("closed, everything says when it opens", async () => {
		const { state } = await openContract("Tidewren", {
			overview: closed,
			outlook: actions({
				offer: refused("window-closed"),
				clause: refused("window-closed"),
			}),
		});
		expect(state("Ofrecer")).toBe("Mercado cerrado Abre el 5 de marzo");
		expect(state("Pagar la cláusula")).toBe(
			"Mercado cerrado Abre el 5 de marzo",
		);
	});

	test("open for the user but not for his club", async () => {
		const { state } = await openContract("Tidewren", {
			overview: (view) => ({
				...view,
				window: { status: "open", closes: 200 },
				lockedBy: null,
			}),
			outlook: actions({ offer: refused("window-closed") }),
		});
		expect(state("Ofrecer")).toBe("Su club no puede vender ahora");
	});

	test.each([
		["over-wage-cap", { by: 9 }, "No te cabe en el tope de sueldos"],
		["league-rule", { rule: "maxRosterSize" }, "Tu plantilla está completa"],
		[
			"league-rule",
			{ rule: "importSlots" },
			"No te quedan plazas de importado",
		],
		["roster-minimum", { role: "mid" }, "Otro equipo se quedaría sin Mid"],
		[
			"roster-minimum",
			{ role: "mid", team: "forge" },
			"Forge se quedaría sin Mid",
		],
		["negotiation-over", {}, "Ya no negocia hasta la próxima ventana"],
		["invalid-command", { path: "player" }, "Trabaja en el staff de un club"],
		["career-ended", {}, "Ahora no se puede"],
	])("an offer refused by %s says why", async (code, params, why) => {
		const { state } = await openContract("Tidewren", {
			outlook: actions({ offer: refused(code, params) }),
		});
		expect(state("Ofrecer")).toBe(why);
	});

	const own = (changes: Partial<Outlook["actions"]>, setup: Setup = {}) =>
		openContract("Kilnara", {
			overview: (view) => ({
				...view,
				window: { status: "open", closes: 200 },
			}),
			...setup,
			outlook: actions(changes),
		});

	test("the user's own: releasing, selling and renewing", async () => {
		const { state } = await own({
			release: { refusal: null, cost: 650_000 },
			sell: { refusal: null },
			renew: { refusal: null },
		});
		expect(state("Rescindir")).toBe("Cuesta 0,65 M$");
		expect(state("Poner en venta")).toBe("Podrán ofrecer por él");
		expect(state("Renovar")).toBe("Hasta 2028 como mucho");
	});

	test.each([
		[{ role: "mid", team: "forge" }, "Es tu único Mid"],
		[{ by: 1, team: "forge" }, "Te faltarían jugadores"],
		[
			{ rule: "importSlots" },
			"Su sustituto no tiene plaza de importado",
			"league-rule",
		],
	])(
		"he cannot be let go with %o",
		async (params, why, code = "roster-minimum") => {
			const { state, isOff } = await own({
				release: { ...refused(code, params), cost: 650_000 },
				sell: refused(code, params),
			});
			expect(state("Rescindir")).toBe(`${why} Cuesta 0,65 M$`);
			// He can still be put up for sale, for when nobody would miss him.
			expect(isOff("Poner en venta")).toBe(false);
			expect(state("Poner en venta")).toBe(why);
		},
	);

	test("without money to release him it says how much is missing", async () => {
		const { state } = await own({
			release: { ...refused("over-budget", { by: 300_000 }), cost: 650_000 },
		});
		expect(state("Rescindir")).toBe("Te faltan 0,30 M$ Cuesta 0,65 M$");
	});

	test("with the day half played, selling waits for it, not for the market", async () => {
		const halted = refused("wrong-action");
		const { state, isOff } = await own({
			sell: halted,
			renew: halted,
			release: { ...halted, cost: 650_000 },
		});
		expect(isOff("Poner en venta")).toBe(true);
		expect(state("Poner en venta")).toBe("Cuando acabes la jornada");
		expect(state("Renovar")).toBe("Cuando acabes la jornada");
		expect(state("Rescindir")).toBe("Cuando acabes la jornada Cuesta 0,65 M$");
	});

	test("half played with the market closed too, it says when it opens", async () => {
		const halted = refused("wrong-action");
		const { state } = await own(
			{ sell: halted, renew: halted, release: { ...halted, cost: 650_000 } },
			{ overview: closed },
		);
		expect(state("Rescindir")).toBe("Cuesta 0,65 M$ Abre el 5 de marzo");
		// Neither renewing nor putting him up for sale needs an open market.
		expect(state("Poner en venta")).toBe("Cuando acabes la jornada");
		expect(state("Renovar")).toBe("Cuando acabes la jornada");
	});

	test("somebody whose clause is paid cannot be kept", async () => {
		const { state } = await own({
			sell: { refusal: null },
			renew: refused("wrong-action"),
			release: { ...refused("wrong-action"), cost: 650_000 },
		});
		expect(state("Renovar")).toBe("Ahora no se puede");
		expect(state("Rescindir")).toBe("Ahora no se puede Cuesta 0,65 M$");
	});

	test("nobody can buy whose contract is over", async () => {
		const { state } = await own(
			{
				sell: refused("wrong-action"),
				renew: { refusal: null },
				release: { refusal: null, cost: 0 },
			},
			{ players: { "forge-mid": { ...until(2025), price: null } } },
		);
		expect(state("Poner en venta")).toBe("Ahora no se puede");
		expect(state("Renovar")).toBe("Hasta 2028 como mucho");
	});

	test("for sale, and with a contract too long to renew", async () => {
		const { state } = await own(
			{
				renew: refused("invalid-command", { path: "years" }),
				sell: refused("window-closed"),
			},
			{
				overview: closed,
				players: { "forge-mid": { ...until(2029), status: "listed" } },
			},
		);
		expect(state("Quitar de la venta")).toBe("Le llegarán menos ofertas");
		expect(state("Renovar")).toBe("Ya firmó hasta 2029");
	});
});

describe("around it", () => {
	test("if the core fails, it says so instead of the contract", async () => {
		const { user } = await openMarket({ failing: "market.outlook" });
		await user.click(rowOf("Tidewren"));
		const card = within(await screen.findByRole("dialog"));
		await user.click(card.getByText("Contrato"));
		expect((await card.findByRole("alert")).textContent).toContain(
			"El núcleo falló al atender la orden.",
		);
		expect(card.queryByText("Cobra al año")).toBeNull();
	});

	test("a user without a club only looks: no reasons and nothing to do", async () => {
		const { view, text, wedge, user, hub } = await openContract("Tidewren", {
			overview: () => null,
			outlook: () => null,
			players: { "shoal-mid": { personality: "loyal" } },
		});
		expect(text()).toContain("Cobra al año");
		expect(view.queryByText("Fichar", { selector: "dt" })).toBeNull();
		expect(text()).not.toContain("para fichar");
		expect(wedge("loyalty").getAttribute("data-share")).toBe("2");
		await user.hover(wedge("loyalty"));
		expect(hub()).toBe("Leal");
		expect(text()).toContain("Es leal: esto le importa el doble.");
	});

	test("comparing two players there is no contract, and it comes back after", async () => {
		const { user, card } = await openContract("Tidewren");
		await user.click(card.getByRole("combobox", { name: "Comparar con" }));
		await user.click(
			(
				await screen.findAllByRole("option", { name: /^Kilnara/ })
			)[0] as Element,
		);
		expect(card.queryByText("Contrato")).toBeNull();
		await user.click(card.getByRole("combobox", { name: "Comparar con" }));
		await user.click(
			(await screen.findAllByRole("option", { name: /^Nadie/ }))[0] as Element,
		);
		expect(await card.findByText("Cobra al año")).toBeTruthy();
	});
});
