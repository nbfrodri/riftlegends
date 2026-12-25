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
import { plain } from "./open-market";
import { careerWith, contractIn, offer, PLAYER, request } from "./seed-market";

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
const alerts = () => screen.findByRole("list", { name: /Avisos|Alerts/ });
const notice = async (name: string | RegExp) =>
	within(await alerts()).findByRole("button", { name });

/** Opens the card from its notice in Inicio. */
async function openCard(
	seed: Seed,
	name: string | RegExp = /ofrece/,
	locale?: string,
) {
	const opened = await open(seed, locale);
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
		isOff: async (name: string | RegExp) =>
			(await button(name)).getAttribute("aria-disabled") === "true",
		press: async (name: string | RegExp) =>
			opened.user.click(await button(name)),
	};
}

describe("Inicio", () => {
	test("tells offers, answers and requests in one list, by deadline", async () => {
		await open(() => ({
			negotiations: [
				offer({ fee: 610_000 }),
				offer({
					from: "forge",
					to: "shoal",
					player: "shoal-sub",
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
			requests: [request({ player: "forge-mid", kind: "renew", until: 1 })],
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
			"Kilnara quiere renovar su contrato Hasta el 2 ene",
			"Shoal ofrece 0,61 M$ por forge sub Hasta el 5 ene",
			"shoal sub pide 273.216 $ al año",
			"Breakwater pide 0,49 M$ por breakwater sub",
		]);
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
			negotiations: ["shoal", "breakwater", "sunspoke"].map((from) =>
				offer({ from }),
			),
			requests: [
				request({ player: "forge-mid" }),
				request({ player: "forge-top" }),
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
		const { text, hub } = await openCard((state) => {
			const { buyout = 0 } = contractIn(state, PLAYER);
			return { negotiations: [offer({ fee: buyout - 1_000 })] };
		});
		expect(text()).toContain("Ofrecen por él");
		expect(text()).toContain("Lo normal");
		expect(text()).toContain("En su posición te queda");
		expect(text()).toContain("Popularidad");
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
		const { hub, noteOf } = await openCard(offers({ salary: 20_000 }));
		expect(hub()).toMatch(/^Se iría por[\d.]+ \$al año$/);
		expect(await noteOf("Vender")).toBe("Se va si Shoal le paga lo que pide");
		expect(await noteOf("Rechazar")).toMatch(/^Sigue contigo hasta \d{4}$/);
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
		const { press, noteOf, text } = await openCard(offers({}));
		expect(await noteOf("Rechazar")).toBe("Quiere ir: se enfadará");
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
	const own = (terms: object) =>
		offers({
			from: "forge",
			to: "shoal",
			player: "shoal-sub",
			fee: 0,
			status: "open",
			...terms,
		});

	test("tells what he asks for beside what he was offered and earns", async () => {
		const { hub, text, noteOf } = await openCard(
			own({ salary: 20_000, asks: { by: "player", amount: 32_000 } }),
			/^shoal sub pide 32\.000\s\$/,
		);
		expect(hub()).toBe("Pide32.000 $al año");
		expect(text()).toContain("Shoal lo vende");
		expect(text()).toMatch(/Le ofreciste20\.000 \$/);
		expect(text()).toContain("Cobra ahora");
		expect(text()).toContain("Para sueldos");
		expect(text()).toContain("Ronda 1 de 3");
		expect(await noteOf(/^Darle/)).toBe("Firma hoy");
	});

	test("giving him what he asks for signs him", async () => {
		const { press, text } = await openCard(
			own({ salary: 20_000, asks: { by: "player", amount: 60_000 } }),
			/^shoal sub pide/,
		);
		await press(/^Darle 60\.000/);
		// The core asks his club again, which wants its price.
		await waitFor(() =>
			expect(text()).toMatch(/Shoal pide [\d,.]+ M?\$|firma/),
		);
	});

	test("while his club has not agreed, it says so and not what he thinks", async () => {
		const { hub, text, button } = await openCard(
			own({ asks: { by: "club", amount: 90_000 } }),
			/^Shoal pide/,
		);
		expect(hub()).toBe("Equilibrado");
		expect(text()).toContain("Shoal pide");
		expect(await button(/^Pagar 0,09/)).toBeTruthy();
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
			/^forge sub pide 1\.300\.000\s\$/,
		);
		expect(text()).toContain("Renovación hasta 2028");
		await press(/^Darle 1\.300\.000/);
		await waitFor(() => expect(text()).toContain("forge sub firma contigo"));
	});
});

describe("a request", () => {
	const asks =
		(kind: string, player = PLAYER): Seed =>
		() => ({
			requests: [request({ player, kind })],
		});

	test("to leave is met by putting him up for sale", async () => {
		const { press, text, hub, noteOf } = await openCard(
			asks("leave"),
			/quiere irse/,
		);
		expect(hub()).toBe("Pideirse");
		expect(text()).toContain("Hasta el 29 ene");
		expect(await noteOf("Negarse")).toBe("Se enfadará");
		await press("Poner en venta");
		await waitFor(() => expect(text()).toContain("forge sub está en venta"));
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
});
