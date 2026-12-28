import type { SavedMarket } from "@rift-legends/contracts";
import {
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
import { plain, until } from "./open-market";
import { careerWith, contractIn, offer, PLAYER, request } from "./seed-market";
import { withView } from "./with-view";

// Plan 17, U1 to U3 (#1620), with the real core: what other clubs offer for
// the user's players, what they answer and what they ask for, from Inicio to
// their card.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	currency.set("usd");
	setViewportHeight(720);
});

const careers = careersCore();
type Seed = (state: SavedState) => Partial<SavedMarket>;
const offers =
	(...terms: object[]): Seed =>
	() => ({ negotiations: terms.map(offer) });

async function open(seed: Seed, locale?: string) {
	careerWith(careers, seed);
	return openCareer(careers, locale);
}
/** The same, with the day of the user's series half played. */
async function openMidDay(seed: Seed) {
	const id = careerWith(careers, () => ({}));
	careers.playToSeries(id);
	careers.edit(id, (state) => Object.assign(state.market, seed(state)));
	return openCareer(careers);
}
const alerts = () => screen.findByRole("list", { name: /Avisos|Alerts/ });
const notice = async (name: string | RegExp) =>
	within(await alerts()).findByRole("button", { name });

/** Opens the card from its notice in Inicio. */
async function openCard(
	seed: Seed,
	name: string | RegExp = /ofrece/,
	locale?: string,
	enter: (seed: Seed, locale?: string) => ReturnType<typeof open> = open,
) {
	const opened = await enter(seed, locale);
	const trigger = await notice(name);
	await opened.user.click(trigger);
	const dialog = await screen.findByRole("dialog");
	const view = await within(dialog).findByRole("region", {
		name: / y | and /,
	});
	const button = (name: string | RegExp) =>
		within(view).findByRole("button", { name });
	return {
		...opened,
		trigger,
		dialog,
		view: within(view),
		button,
		text: () => plain(view.textContent),
		hub: () => plain(view.querySelector('[data-slot="hub"]')?.textContent),
		/** What a button says besides its name. */
		noteOf: async (name: string | RegExp) => {
			const id = (await button(name)).getAttribute("aria-describedby");
			return plain(id && document.getElementById(id)?.textContent);
		},
		/** Whether what it says is a warning. */
		warns: async (name: string | RegExp) => {
			const id = (await button(name)).getAttribute("aria-describedby");
			const note = id && document.getElementById(id);
			return note ? note.classList.contains("text-warn") : null;
		},
		isOff: async (name: string | RegExp) =>
			(await button(name)).getAttribute("aria-disabled") === "true",
		press: async (name: string | RegExp) =>
			opened.user.click(await button(name)),
	};
}

describe("Inicio", () => {
	// The market may act before the next day played, the one of the sidebar: a
	// day before it is not told as past (#1887).
	test("tells offers, answers and requests in one list, by deadline", async () => {
		await open(() => ({
			negotiations: [
				offer({ fee: 610_000 }),
				offer({
					from: "forge",
					to: "shoal",
					player: "shoal-sub",
					fee: 900_000,
					salary: 20_000,
					status: "open",
					asks: { by: "player", amount: 273_216 },
				}),
				offer({
					from: "forge",
					to: "breakwater",
					player: "breakwater-sub",
					status: "open",
					asks: { by: "club", amount: 490_000 },
				}),
			],
			requests: [request({ player: "forge-mid", kind: "renew", until: 40 })],
		}));
		const lines = within(await alerts())
			.getAllByRole("button")
			.map((button) => {
				const read = button.cloneNode(true) as HTMLElement;
				for (const hidden of read.querySelectorAll("[aria-hidden]"))
					hidden.remove();
				return plain(read.textContent);
			});
		expect(lines).toEqual([
			"Shoal ofrece 0,61 M$ por forge sub Hasta el 5 ene",
			expect.stringMatching(/^shoal sub pide [\d.]+ \$ al año Hasta el 5 ene$/),
			expect.stringMatching(
				/^Breakwater pide [\d,]+ M\$ por breakwater sub Hasta el 5 ene$/,
			),
			"Kilnara quiere renovar su contrato Hasta el 10 feb",
		]);
	});

	test("tells whose contract got a season by itself, and opens his card (#1886)", async () => {
		const { user } = await open(() => ({
			extended: [PLAYER] as unknown as NonNullable<SavedMarket["extended"]>,
		}));
		const told = await notice(/^forge sub sigue un año más/);
		expect(plain(told.textContent)).toContain(
			"Nadie más juega en su posición. Cobra lo mismo.",
		);
		await user.click(told);
		expect(
			await within(await screen.findByRole("dialog")).findByText(
				/era tu único Top/,
			),
		).toBeTruthy();
	});

	test("whoever stays by himself and asks for something is one notice", async () => {
		await open(() => ({
			extended: [PLAYER] as unknown as NonNullable<SavedMarket["extended"]>,
			requests: [request({ kind: "renew" })],
		}));
		const told = await notice(/^forge sub/);
		expect(plain(told.textContent)).toBe(
			"forge sub sigue un año más Cobra lo mismo y quiere renovar. Hasta el 29 ene",
		);
		expect(screen.getAllByRole("button", { name: /^forge sub/ })).toHaveLength(
			1,
		);
	});

	test("opens the card on «Contrato» and gets the focus back", async () => {
		const { user, dialog, trigger, view } = await openCard(offers({}));
		expect(
			(
				within(dialog).getByRole("radio", {
					name: "Contrato",
				}) as HTMLInputElement
			).checked,
		).toBe(true);
		expect(
			view.getByRole("heading", { name: "forge sub y Shoal" }),
		).toBeTruthy();
		await user.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(document.activeElement).toBe(trigger);
	});

	test("who is sold is no longer told as a new resident", async () => {
		careerWith(careers, offers({}));
		const apis = careers.apis();
		// It takes four seasons to be one, so the view says it while he stays.
		let isOwn = true;
		apis.core.subscribe((facts) => {
			if (facts.some(({ type }) => type === "market.transferred"))
				isOwn = false;
		});
		withView(apis, "career.overview", (home) =>
			home && isOwn
				? {
						...home,
						residents: [{ player: PLAYER, handle: "forge sub" }] as never,
					}
				: home,
		);
		const { user } = await openCareer({ ...careers, apis: () => apis });
		await notice(/^forge sub ya es residente/);
		await user.click(await notice(/ofrece/));
		await user.click(await screen.findByRole("button", { name: "Vender" }));
		await waitFor(() => expect(isOwn).toBe(false));
		await user.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		await waitFor(() =>
			expect(screen.queryByText(/ya es residente/)).toBeNull(),
		);
	});

	test("the focus goes to the heading if the notice is gone", async () => {
		const { user, press, text } = await openCard(offers({}));
		await press("Rechazar");
		await waitFor(() => expect(text()).toContain("Has rechazado"));
		await user.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(document.activeElement).toBe(
			screen.getByRole("heading", { level: 1, name: "Inicio" }),
		);
	});

	test("from «N avisos más», the focus goes back to that button", async () => {
		const { user } = await open(() => ({
			negotiations: [PLAYER, "forge-bot", "forge-support"].map((player) =>
				offer({ player }),
			),
			requests: [
				request({ player: "forge-mid" }),
				request({ player: "forge-top", kind: "minutes" }),
			],
		}));
		const more = await notice("2 avisos más");
		await user.click(more);
		const all = within(await screen.findByRole("dialog", { name: "Avisos" }));
		await user.click(
			all.getAllByRole("button", { name: /quiere/ })[0] as Element,
		);
		await screen.findByRole("region", { name: / y / });
		await user.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(document.activeElement).toBe(more);
	});

	test("without offers nor requests, nothing", async () => {
		await open(() => ({}));
		expect(screen.queryByRole("list", { name: "Avisos" })).toBeNull();
	});
});

describe("an offer received", () => {
	test("shows what they pay, who is left and the money after it", async () => {
		const { text, hub, view } = await openCard((state) => {
			const { buyout = 0 } = contractIn(state, PLAYER);
			return { negotiations: [offer({ fee: buyout - 1_000 })] };
		});
		expect(text()).toContain("Ofrecen por él");
		expect(text()).toContain("Lo normal");
		expect(text()).toContain("En su posición te queda");
		expect(text()).toContain("Popularidad");
		// Today's: its word, out of four, and how it moves.
		const known = await view.findByRole("img", { name: /^Popularidad: / });
		expect(known.querySelectorAll('[data-slot="popularity-step"]').length).toBe(
			4,
		);
		expect(known.getAttribute("aria-label")).toContain("Igual que");
		expect(text()).toContain("Para fichar");
		expect(text()).toContain("Ronda 1 de 3");
		expect(hub()).toBe("Se iría");
	});

	test("the wheel is of the club that offers", async () => {
		const { user, view, text } = await openCard(offers({}));
		view.getByRole("slider").focus();
		await view.findByRole("heading", { name: "Dinero" });
		// Salaries in full, or two alike would read the same.
		expect(text()).toContain("1.500.000 $");
		await user.keyboard("{ArrowRight}");
		expect(view.getByRole("heading", { name: "Ganar" })).toBeTruthy();
		expect(text()).toContain("Shoal");
		expect(text()).toContain("Forge");
	});

	test("who wants more says for how much he would go", async () => {
		const { hub, noteOf, warns } = await openCard(offers({ salary: 20_000 }));
		expect(hub()).toMatch(/^Se iría por[\d.]+ \$al año$/);
		expect(await noteOf("Vender")).toBe("Se va si Shoal le paga lo que pide");
		expect(await noteOf("Rechazar")).toMatch(/^Sigue contigo hasta \d{4}$/);
		expect(await warns("Rechazar")).toBe(false);
	});

	test("selling tells it, and he is no longer the user's", async () => {
		const { press, noteOf, view } = await openCard(offers({}));
		expect(await noteOf("Vender")).toBe("Se va hoy");
		await press("Vender");
		await waitFor(() =>
			expect(plain(view.getByRole("status").textContent)).toBe(
				"forge sub ficha por Shoal",
			),
		);
		await view.findByLabelText("Qué puedes hacer");
		expect(view.queryByRole("button", { name: "Vender" })).toBeNull();
	});

	test("refusing who wants to go warns first and upsets him", async () => {
		const { press, noteOf, warns, text } = await openCard(offers({}));
		expect(await noteOf("Rechazar")).toBe("Quiere ir: se enfadará");
		expect(await warns("Rechazar")).toBe(true);
		await press("Rechazar");
		await waitFor(() =>
			expect(text()).toContain(
				"Has rechazado la oferta de Shoal. forge sub se ha enfadado.",
			),
		);
	});

	test("asking for more warns that they can close it at once", async () => {
		const { press, button, noteOf, view, text } = await openCard(offers({}));
		await press("Pedir más");
		const slider = view.getByRole("slider", { name: "Pides" });
		const send = await button(/^Pedir [\d,.]+/);
		expect(await noteOf(/^Pedir [\d,.]+/)).toBe(
			"Si pueden pagarlo, se vende hoy",
		);
		const before = plain(send.textContent);
		const wouldHave = () => /tendrías ([\d,.]+)/.exec(text())?.[1];
		const forTheirs = wouldHave();
		expect(forTheirs).toBeTruthy();
		fireEvent.change(slider, {
			target: { value: (slider as HTMLInputElement).max },
		});
		expect(plain(send.textContent)).not.toBe(before);
		expect(wouldHave()).not.toBe(forTheirs);
		expect(slider.getAttribute("aria-valuetext")).toBeTruthy();
		await press("Volver");
		expect(await button("Pedir más")).toBe(document.activeElement);
		await press("Pedir más");
		fireEvent.change(view.getByRole("slider", { name: "Pides" }), {
			target: { value: "999" },
		});
		await press(/^Pedir [\d,.]+/);
		await waitFor(() => expect(text()).toContain("Shoal ofrece ahora"));
		expect(text()).toContain("Ronda 2 de 3");
	});

	test.each([
		[
			"he would ask for more himself",
			offers({ salary: 20_000 }),
			"Se va si también le pagan lo que pide",
			false,
		],
		[
			"he could ask for no more",
			offers({ salary: 20_000, round: 2 }),
			"Última ronda: él ya no podría pedir más",
			true,
		],
		[
			"he does not want to go",
			() => ({ negotiations: [offer()], joined: { [PLAYER]: 1990 } }),
			"Él dirá que no",
			true,
		],
	] as const)(
		"asking for more warns that %s",
		async (_, seed, note, warned) => {
			const { press, noteOf, warns } = await openCard(seed as Seed);
			await press("Pedir más");
			expect(await noteOf(/^Pedir [\d,.]+/)).toBe(note);
			expect(await warns(/^Pedir [\d,.]+/)).toBe(warned);
		},
	);

	test("nothing can be answered with a day half played", async () => {
		const { isOff, noteOf } = await openCard(
			offers({}),
			undefined,
			undefined,
			openMidDay,
		);
		for (const name of ["Rechazar", "Pedir más", "Vender"]) {
			expect(await isOff(name)).toBe(true);
			expect(await noteOf(name)).toBe("Cuando acabes la jornada");
		}
	});

	test("an answer is sent once, however often it is pressed", async () => {
		const { core, press } = await openCard(offers({}));
		const send = vi.mocked(core.send);
		const query = vi.mocked(core.query);
		const [sends, asks] = [send, query].map((fn) => fn.getMockImplementation());
		let deliver = () => {};
		const held = new Promise<void>((resolve) => {
			deliver = resolve;
		});
		send.mockClear();
		send.mockImplementation(async (command) => {
			await held;
			return (sends as typeof core.send)(command);
		});
		await press("Rechazar");
		await press("Vender");
		expect(send).toHaveBeenCalledTimes(1);
		// Told, but what waits for the user has not been read again yet.
		query.mockImplementation((asked) =>
			asked.kind.startsWith("market.")
				? new Promise(() => {})
				: (asks as typeof core.query)(asked),
		);
		deliver();
		await waitFor(() =>
			expect(document.activeElement?.textContent).toContain("Has rechazado"),
		);
		await press("Vender");
		expect(send).toHaveBeenCalledTimes(1);
	});

	test("a little more, which they can pay, sells him", async () => {
		const { press, text } = await openCard(offers({}));
		await press("Pedir más");
		await press(/^Pedir [\d,.]+/);
		await waitFor(() => expect(text()).toContain("forge sub ficha por Shoal"));
	});

	test("in the last round there is nothing more to ask for", async () => {
		const { isOff, noteOf } = await openCard(offers({ round: 3 }));
		expect(await isOff("Pedir más")).toBe(true);
		expect(await noteOf("Pedir más")).toBe("Última ronda");
	});

	test("a clause that is paid cannot be refused, and says why", async () => {
		const { isOff, noteOf, text } = await openCard(
			(state) => ({
				negotiations: [
					offer({ kind: "buyout", fee: contractIn(state, PLAYER).buyout }),
				],
			}),
			/paga la cláusula/,
		);
		expect(text()).toContain("Pagan su cláusula");
		for (const name of ["Rechazar", "Pedir más"]) {
			expect(await isOff(name)).toBe(true);
			expect(await noteOf(name)).toBe("Con la cláusula pagada, decide él");
		}
		expect(await isOff("Vender")).toBe(false);
	});

	test("the only one of his position cannot be sold, and says why", async () => {
		const { isOff, noteOf, text } = await openCard(
			offers({ player: "forge-mid" }),
		);
		expect(text()).toContain("Te quedas sin Mid");
		expect(await isOff("Vender")).toBe(true);
		expect(await noteOf("Vender")).toBe("Es tu único Mid");
		expect(await isOff("Rechazar")).toBe(false);
	});

	test("two offers for him are told apart, from the one of the notice", async () => {
		const { user, view } = await openCard(
			offers({}, { from: "breakwater", fee: 20_000 }),
			/Breakwater ofrece/,
		);
		const group = within(
			view.getByRole("radiogroup", { name: "Qué respondes" }),
		);
		const chosen = () =>
			group
				.getAllByRole("radio")
				.map((radio) => (radio as HTMLInputElement).checked);
		expect(chosen()).toEqual([false, true]);
		await user.click(group.getByRole("radio", { name: "Shoal" }));
		expect(
			view.getByRole("heading", { name: "forge sub y Shoal" }),
		).toBeTruthy();
	});

	test("in English and in euros", async () => {
		currency.set("eur");
		const { view, text, noteOf } = await openCard(
			offers({ fee: 610_000 }),
			/^Shoal offers €0\.54M for forge sub/,
			"en-US",
		);
		expect(text()).toContain("€0.54M");
		expect(await noteOf("Refuse")).toBe("Wants to go: will be upset");
		expect(view.getByRole("button", { name: "Sell" })).toBeTruthy();
	});
});

describe("the answer to an offer of the user's", () => {
	const SUB = "shoal-sub";
	/** Forge's offer for him, with what his club wants. */
	const own =
		(terms: object, market: Partial<SavedMarket> = {}): Seed =>
		(state) => ({
			...market,
			negotiations: [
				offer({
					from: "forge",
					to: "shoal",
					player: SUB,
					fee: (contractIn(state, SUB).buyout ?? 0) - 1,
					salary: 20_000,
					status: "open",
					asks: { by: "player", amount: 32_000 },
					...terms,
				}),
			],
		});

	test("tells what he asks for today beside what he was offered and earns", async () => {
		const { trigger, hub, text, noteOf, button } = await openCard(
			own({}),
			/^shoal sub pide/,
		);
		const asked = / ([\d.]+ \$)/.exec(plain(trigger.textContent))?.[1];
		expect(asked).toBeTruthy();
		expect(asked).not.toBe("32.000 $");
		expect(hub()).toBe(`Pide${asked}al año`);
		expect(text()).toContain("Shoal lo vende");
		expect(text()).toMatch(/Le ofreciste20\.000 \$/);
		expect(text()).toContain("Cobra ahora");
		expect(text()).toContain("Para sueldos");
		expect(text()).toContain("Ronda 1 de 3");
		expect(plain((await button(/^Darle/)).textContent)).toBe(`Darle ${asked}`);
		expect(await noteOf(/^Darle/)).toBe("Firma hoy");
	});

	test("giving him what he asks for signs him", async () => {
		const { press, text } = await openCard(own({}), /^shoal sub pide/);
		await press(/^Darle/);
		await waitFor(() => expect(text()).toContain("shoal sub firma contigo"));
	});

	test("who would come no more has no figure to give", async () => {
		await open((state) => ({
			...own({}, { joined: { [SUB]: 1990 } as SavedMarket["joined"] })(state),
			requests: [request()],
		}));
		await notice(/forge sub quiere irse/);
		expect(
			within(await alerts()).queryByRole("button", { name: /shoal sub/ }),
		).toBeNull();
	});

	test("a free agent does not sign at once: he chooses", async () => {
		careerWith(careers, own({}));
		const opened = await openCareer(careers);
		const query = vi.mocked(opened.core.query);
		const ask = query.getMockImplementation() as (
			asked: object,
		) => Promise<{ view: { own: object } }>;
		query.mockImplementation((async (asked: { kind: string }) => {
			const answer = await ask(asked);
			if (asked.kind !== "market.opinions") return answer;
			const { view } = answer;
			const own = { ...view.own, met: "chooses" };
			return { ...answer, view: { ...view, own } };
		}) as never);
		const { noteOf } = await openCard(
			own({}),
			/^shoal sub pide/,
			undefined,
			async () => opened,
		);
		expect(await noteOf(/^Darle/)).toBe("Elige el próximo día de mercado");
	});

	test("while his club has not agreed, it says so and not what he thinks", async () => {
		const { hub, text, button } = await openCard(
			own({ fee: 0, asks: { by: "club", amount: 90_000 } }),
			/^Shoal pide/,
		);
		expect(hub()).toBe("Equilibrado");
		expect(text()).toContain("Shoal pide");
		// Its price of today, whatever it was when it answered.
		expect(await button(/^Pagar [\d,.]+/)).toBeTruthy();
		expect(text()).not.toContain("0,09 M$");
	});

	test("a renewal he asks more for can be signed there", async () => {
		const { press, text } = await openCard(
			offers({
				from: "forge",
				kind: "renew",
				fee: 0,
				years: 3,
				salary: 20_000,
				status: "open",
				asks: { by: "player", amount: 1_300_000 },
			}),
			/^forge sub pide/,
		);
		expect(text()).toContain("Renovación hasta 2028");
		await press(/^Darle/);
		await waitFor(() => expect(text()).toContain("forge sub firma contigo"));
	});
});

describe("a request", () => {
	const asks =
		(kind: string, player = PLAYER): Seed =>
		() => ({
			requests: [request({ player, kind })],
		});

	test.each([
		["minutes", "competitor", /quiere jugar/, "más de un tercio"],
		["renew", "mercenary", /quiere renovar/, "más de un 25"],
	] as const)(
		"explains the %s threshold in the existing text",
		async (kind, personality, name, reason) => {
			const { text } = await openCard(asks(kind), name, undefined, (seed) => {
				careerWith(careers, seed);
				const apis = careers.apis();
				withView(apis, "market.players", (rows) =>
					rows.map((row) =>
						row.player === PLAYER
							? { ...row, ...until(2027), personality }
							: row,
					),
				);
				return openCareer({ ...careers, apis: () => apis });
			});
			expect(text()).toContain(reason);
			expect(text()).toContain("Se cumple si");
		},
	);

	test("explains a departure decided by the missed season", async () => {
		const { text } = await openCard(
			() => ({ requests: [request({ missedSeason: true })] }),
			/quiere irse/,
		);
		expect(text()).toContain("Como Ambicioso, pide irse porque");
	});

	test("explains why loyalty cancels the ambition penalty", async () => {
		const { text } = await openCard(
			asks("renew"),
			/quiere renovar/,
			undefined,
			(seed) => {
				careerWith(careers, seed);
				const apis = careers.apis();
				withView(apis, "market.opinions", (view) =>
					view?.request
						? { ...view, request: { ...view.request, ignoredAmbition: true } }
						: view,
				);
				return openCareer({ ...careers, apis: () => apis });
			},
		);
		expect(text()).toContain("pero como Leal no lo tiene en cuenta.");
	});

	test("to leave is met by putting him up for sale", async () => {
		const { press, text, hub, noteOf, warns } = await openCard(
			asks("leave"),
			/quiere irse/,
		);
		expect(hub()).toBe("Pideirse");
		expect(text()).not.toContain("Como Ambicioso");
		expect(text()).toContain("Hasta el 29 ene");
		expect(await noteOf("Negarse")).toBe("Se enfadará");
		expect(await warns("Negarse")).toBe(true);
		await press("Poner en venta");
		await waitFor(() => expect(text()).toContain("forge sub está en venta"));
	});

	test("that ends before the next day played says its day, still to come (#1741)", async () => {
		const { text } = await openCard(
			() => ({ requests: [request({ kind: "leave", until: 1 })] }),
			/quiere irse/,
		);
		expect(text()).toContain("Hasta el 2 ene");
	});

	test.each([
		["renew", /quiere renovar/, "Se cumple si le renuevas antes."],
		["minutes", /quiere jugar/, "Se cumple si pasa a ser titular antes."],
	])("to %s says what meets it and can be denied", async (kind, name, how) => {
		const { press, text, view } = await openCard(asks(kind), name);
		expect(text()).toContain(how);
		expect(view.queryByRole("button", { name: "Poner en venta" })).toBeNull();
		await press("Negarse");
		await waitFor(() =>
			expect(text()).toContain("Le has dicho que no a forge sub"),
		);
	});

	test("who is upset already does not get more upset", async () => {
		const { noteOf, warns } = await openCard(
			() => ({
				requests: [request()],
				unsettled: [PLAYER] as unknown as SavedMarket["unsettled"],
			}),
			/quiere irse/,
		);
		expect(await noteOf("Negarse")).toBe("Lo recordará al negociar");
		expect(await warns("Negarse")).toBe(false);
	});

	test("waits until the day half played is over", async () => {
		const { isOff, noteOf, warns } = await openCard(
			asks("leave"),
			/quiere irse/,
			undefined,
			openMidDay,
		);
		for (const name of ["Negarse", "Poner en venta"]) {
			expect(await isOff(name)).toBe(true);
			expect(await noteOf(name)).toBe("Cuando acabes la jornada");
			expect(await warns(name)).toBe(false);
		}
	});
});
