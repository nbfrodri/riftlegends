import {
	DECISION_FACTORS,
	type MarketClosed,
	type MarketNegotiations,
	type MarketOpinions,
	marketClosed,
	marketNegotiations,
	marketOpinions,
} from "@rift-legends/contracts";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { currency } from "../src/renderer/settings/currency";
import { openMarket, plain, rowOf, type Setup } from "./open-market";

// The view of the negotiations (plan 17, G1, G2 and J3; #1887), with the real
// core and a fictional career of four clubs.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	currency.set("usd");
	setViewportHeight(720);
});

const base = {
	from: "forge",
	to: "shoal",
	player: "shoal-top",
	kind: "transfer",
	fee: 560_000,
	salary: 230_000,
	years: 2,
};
const open = (offer: object): MarketNegotiations[number] => {
	const [parsed] = marketNegotiations.parse([
		{
			...base,
			offerId: "own",
			round: 1,
			asks: null,
			status: "your-turn",
			day: 11,
			...offer,
		},
	]);
	if (!parsed) throw new Error("no offer");
	return parsed;
};
const over = (offer: object): MarketClosed[number] => {
	const [parsed] = marketClosed.parse([
		{
			...base,
			offerId: "over",
			outcome: "refused",
			club: "accept",
			person: "reject",
			asked: { club: null, person: null },
			ended: null,
			chose: null,
			day: 7,
			...offer,
		},
	]);
	if (!parsed) throw new Error("no offer");
	return parsed;
};
const mine = { from: "shoal", to: "forge", player: "forge-top" };
const says = (
	offerId: string,
	answer: "accept" | "counter" | "reject",
	ask: number | null = null,
): MarketOpinions["received"][number] => {
	const reasons = DECISION_FACTORS.map((factor) => ({
		factor,
		weight: 1,
		effect: 0,
	}));
	const [said] = marketOpinions.parse({
		received: [
			{
				offerId,
				opinion: { answer, ask, reasons },
				club: {
					teamLevel: 60,
					goal: null,
					rival: null,
					place: "home",
					seasons: 0,
					countedSeasons: 0,
				},
				upsets: false,
				raise: null,
				sale: {
					refusal: null,
					limits: {
						transfers: 1,
						wages: 1,
						leagueWages: null,
						wageLimit: { by: "board", cap: 2, left: 1 },
						reserved: { transfers: 0, wages: 0, players: 0 },
						roster: { players: 6, min: 5, max: 20 },
						minimumSalary: 1,
					},
				},
			},
		],
		own: null,
		request: null,
	}).received;
	if (!said) throw new Error("no opinion");
	return said;
};

const VIEWS = { "es-ES": "Negociaciones", "en-US": "Negotiations" };
async function openTalks(setup: Setup = {}) {
	const opened = await openMarket({ negotiations: [], closed: [], ...setup });
	const name = VIEWS[(setup.locale ?? "es-ES") as keyof typeof VIEWS];
	await opened.user.click(
		screen.getByRole("radio", { name: new RegExp(name) }),
	);
	return opened;
}
const group = async (name: string) =>
	within(await screen.findByRole("region", { name }));
/** What the row says, read whole. */
const rows = async (name: string) =>
	(await group(name)).getAllByRole("button").map((row) => {
		const read = row.cloneNode(true) as HTMLElement;
		for (const hidden of read.querySelectorAll("[aria-hidden]"))
			hidden.remove();
		return plain(read.textContent).replace(/\s+/g, " ").trim();
	});

describe("the three yeses (G1)", () => {
	test("groups what waits for the user, for others and what is over", async () => {
		await openTalks({
			negotiations: [
				open({
					offerId: "asked",
					asks: { by: "player", amount: 273_216 },
				}),
				open({
					offerId: "free",
					to: null,
					kind: "sign",
					fee: 0,
					status: "waiting",
					player: "breakwater-top",
				}),
				open({ ...mine, offerId: "his" }),
			],
			received: [says("his", "counter", 359_824)],
			closed: [over({})],
		});
		expect(await rows("Te toca responder")).toEqual([
			"Brinejack Top Shoal: Lo vende por 0,56 M$ Tú: Responder Le ofreciste 230.000 $ al año El jugador: Pide 273.216 $ al año Hasta el 12 ene",
			"Emberjaw Top Shoal: Ofrece 0,56 M$ Tú: Responder ¿Lo vendes? El jugador: Se iría por 359.824 $ al año Hasta el 12 ene",
		]);
		expect(await rows("Esperan respuesta")).toEqual([
			"Mooro Top Está libre Tú: Ofreces 230.000 $ al año El jugador: Le interesa Elige el 12 ene",
		]);
		expect(await rows("Cerradas en esta ventana")).toEqual([
			"Brinejack Shoal: Lo vendía por 0,56 M$ Tú: Ofreciste 230.000 $ al año El jugador: Prefiere seguir 8 ene",
		]);
	});

	test("a club that asks for more has not asked the player yet", async () => {
		await openTalks({
			negotiations: [open({ asks: { by: "club", amount: 700_000 } })],
		});
		expect(await rows("Te toca responder")).toEqual([
			"Brinejack Top Shoal: Pide 0,70 M$ Tú: Responder Le ofreciste 0,56 M$ Hasta el 12 ene",
		]);
	});

	// The sidebar shows the next day played, and the market may act before it.
	test("a day before the next one played is not shown as past", async () => {
		await openTalks({
			negotiations: [
				open({ day: -3, asks: { by: "player", amount: 273_216 } }),
				open({
					offerId: "free",
					to: null,
					kind: "sign",
					fee: 0,
					status: "waiting",
					player: "breakwater-top",
					day: -3,
				}),
			],
		});
		const [turn] = await rows("Te toca responder");
		expect(turn).toMatch(/Antes de continuar$/);
		const [waits] = await rows("Esperan respuesta");
		expect(waits).toMatch(/Elige al continuar$/);
	});

	test("a renewal has no other club, and no rush", async () => {
		await openTalks({
			negotiations: [
				open({
					to: "forge",
					player: "forge-mid",
					kind: "renew",
					fee: 0,
					day: null,
					asks: { by: "player", amount: 300_000 },
				}),
			],
		});
		const [row] = await rows("Te toca responder");
		expect(row).toMatch(/^Kilnara Mid Ya es tuyo Tú: .*Sin prisa$/);
	});

	test("a paid clause leaves nothing to answer", async () => {
		await openTalks({
			negotiations: [
				open({ ...mine, kind: "buyout", status: "waiting", offerId: "his" }),
			],
			received: [says("his", "reject")],
		});
		const [row] = await rows("Esperan respuesta");
		expect(row).toContain("Shoal: Paga la cláusula 0,56 M$");
		expect(row).toContain("Tú: No puedes negarte El jugador: No quiere irse");
		expect(screen.queryByText("Responder")).toBeNull();
	});

	test.each<[string, object, string]>([
		["signed", { outcome: "signed", person: "accept" }, "El jugador: Firma"],
		[
			"not for sale",
			{ club: "reject", person: null },
			"Shoal: No lo vende Tú: Ofreciste 0,56 M$",
		],
		[
			"a price not met",
			{
				outcome: "expired",
				club: "counter",
				person: null,
				asked: { club: 700_000, person: null },
			},
			"Shoal: Pedía 0,70 M$",
		],
		[
			"a salary not met",
			{
				outcome: "expired",
				person: "counter",
				asked: { club: null, person: 300_000 },
			},
			"El jugador: Pedía 300.000 $ al año",
		],
		[
			"another club chosen",
			{ to: null, kind: "sign", fee: 0, club: null, chose: "breakwater" },
			"Estaba libre Tú: Ofreciste 230.000 $ al año El jugador: Eligió a Breakwater",
		],
		[
			"taken back",
			{ outcome: "withdrawn", person: "interested" },
			"Tú: Retiraste la oferta El jugador: Le interesaba",
		],
		[
			"unanswered",
			{ ...mine, outcome: "expired", club: null, person: "accept" },
			"Shoal: Ofrecía 0,56 M$ Tú: No respondiste El jugador: Se iría",
		],
		[
			"sold",
			{ ...mine, outcome: "signed", person: "accept" },
			"Tú: Lo vendiste El jugador: Se fue",
		],
		[
			"not sold",
			{ ...mine, club: "reject", person: "accept" },
			"Tú: No lo vendiste",
		],
		[
			"a salary he asked for after the user's price",
			{
				...mine,
				outcome: "expired",
				club: "counter",
				person: "counter",
				asked: { club: 3_574_986, person: 1_651_644 },
			},
			"Tú: Pediste 3,57 M$ El jugador: Se iría por 1.651.644 $ al año",
		],
		[
			"not sold, whatever he asked for",
			{
				...mine,
				club: "reject",
				person: "counter",
				asked: { club: null, person: 1_651_644 },
			},
			"Tú: No lo vendiste El jugador: Se iría por 1.651.644 $ al año",
		],
		[
			"accepted, and he stayed",
			{ ...mine, club: "accept", person: "reject" },
			"Tú: Aceptaste El jugador: No quería irse",
		],
		[
			"nothing for the club",
			{ fee: 0, club: "reject", person: null },
			"Shoal: No lo vende Tú: Ofreciste 0 $",
		],
		[
			"renewed with the offer to answer",
			{
				...mine,
				outcome: "expired",
				club: null,
				person: null,
				ended: "renewed",
			},
			"Tú: Lo renovaste",
		],
		[
			"released with the offer to answer",
			{
				...mine,
				outcome: "expired",
				club: null,
				person: null,
				ended: "released",
			},
			"Tú: Lo rescindiste",
		],
		["without a day", { day: null }, "Prefiere seguir"],
	])("closed: %s", async (_, offer, text) => {
		await openTalks({ closed: [over(offer)] });
		expect((await rows("Cerradas en esta ventana"))[0]).toContain(text);
	});

	test("the tab counts only what waits for the user", async () => {
		await openMarket({
			negotiations: [
				open({ asks: { by: "player", amount: 1 } }),
				open({ offerId: "free", status: "waiting" }),
			],
		});
		const tab = await screen.findByRole("radio", { name: /Negociaciones/ });
		await waitFor(() => {
			const id = tab.getAttribute("aria-describedby") ?? "";
			expect(document.getElementById(id)?.textContent).toBe(
				"1 espera tu respuesta",
			);
		});
	});

	test("with none, explains how to start one", async () => {
		const { user } = await openTalks();
		await screen.findByRole("heading", {
			name: "Un fichaje son tres síes",
		});
		expect(screen.getByText("Su club lo vende")).toBeTruthy();
		await user.click(screen.getByRole("button", { name: "Buscar jugadores" }));
		expect(screen.getByRole("table")).toBeTruthy();
	});

	test("in English too", async () => {
		await openTalks({
			locale: "en-US",
			negotiations: [open({ asks: { by: "player", amount: 273_216 } })],
		});
		expect(await rows("Your turn")).toEqual([
			"Brinejack Top Shoal: Sells for $0.56M You: Answer You offered $230,000 a year The player: Asks for $273,216 a year Until Jan 12",
		]);
	});

	test("says why it cannot be read", async () => {
		await openTalks({ failing: "market.closed" });
		expect(await screen.findByRole("alert")).toBeTruthy();
	});

	test("does not wait for the club's money, which may fail", async () => {
		await openTalks({ failing: "career.finances", closed: [over({})] });
		expect(await rows("Cerradas en esta ventana")).toHaveLength(1);
	});
});

describe("into the card and back (G2)", () => {
	test("opens the player on the contract, and the focus returns to the row", async () => {
		const { user } = await openTalks({ closed: [over({})] });
		const row = (await group("Cerradas en esta ventana")).getByRole("button");
		row.focus();
		await user.keyboard("{Enter}");
		const dialog = await screen.findByRole("dialog");
		const view = within(dialog).getByRole("radio", { name: "Contrato" });
		expect((view as HTMLInputElement).checked).toBe(true);
		await user.keyboard("{Escape}");
		await waitFor(() => expect(document.activeElement).toBe(row));
	});
});

describe("the card of an offer (G2)", () => {
	test("opens on the offer of the row, not on the first", async () => {
		const { user } = await openTalks({
			negotiations: [
				open({ ...mine, offerId: "one" }),
				open({ ...mine, offerId: "two", from: "breakwater" }),
			],
			received: [says("one", "accept"), says("two", "accept")],
		});
		const rows = (await group("Te toca responder")).getAllByRole("button");
		await user.click(rows[1] as HTMLElement);
		const dialog = await screen.findByRole("dialog");
		const chosen = await within(dialog).findByRole("radio", {
			name: /Breakwater/,
		});
		expect((chosen as HTMLInputElement).checked).toBe(true);
	});

	test("the focus follows a row that changes group", async () => {
		const negotiations = [open({ ...mine, offerId: "his" })];
		const closed: MarketClosed = [];
		const { user, tell } = await openTalks({
			negotiations,
			closed,
			received: [says("his", "accept")],
		});
		const row = (await group("Te toca responder")).getByRole("button");
		row.focus();
		await user.keyboard("{Enter}");
		await screen.findByRole("dialog");
		negotiations.length = 0;
		closed.push(over({ ...mine, offerId: "his", club: "reject" }));
		await tell("market.offerAnswered");
		await waitFor(() => expect(row.isConnected).toBe(false));
		await user.keyboard("{Escape}");
		await waitFor(() => {
			const moved = document.querySelector('[data-offer="his"]');
			expect(moved).not.toBeNull();
			expect(document.activeElement).toBe(moved);
		});
	});
});

describe("from one view to another (J3)", () => {
	test("keeps the search and the order of the players", async () => {
		const { user } = await openMarket();
		await user.type(screen.getByRole("searchbox"), "shoal");
		await user.click(screen.getByRole("button", { name: /Edad/ }));
		const names = () =>
			screen.getAllByRole("row").map(({ textContent }) => textContent);
		const before = names();
		await user.click(screen.getByRole("radio", { name: /Negociaciones/ }));
		expect(screen.queryByRole("table")).toBeNull();
		await user.click(screen.getByRole("radio", { name: "Jugadores" }));
		expect(rowOf("Brinejack")).toBeTruthy();
		expect(names()).toEqual(before);
	});
});

test("a link from another screen opens this view", async () => {
	const { router } = await openMarket({ negotiations: [open({})], closed: [] });
	const isOpen = (name: RegExp) =>
		(screen.getByRole("radio", { name }) as HTMLInputElement).checked;
	expect(isOpen(/Jugadores/)).toBe(true);
	await act(() => router.navigate({ to: "/carrera" }));
	await act(() =>
		router.navigate({ to: "/carrera/mercado", search: { view: "talks" } }),
	);
	await waitFor(() => expect(isOpen(/Negociaciones/)).toBe(true));
	await act(() => router.navigate({ to: "/carrera" }));
	await act(() => router.navigate({ to: "/carrera/mercado" }));
	await waitFor(() => expect(isOpen(/Jugadores/)).toBe(true));
});

test("a director the club's own limits stop does not wait for the user's (#1621)", async () => {
	await openTalks({
		negotiations: [
			open({
				asks: { by: "player", amount: 273_216 },
				director: {
					person: "bo",
					level: 68,
					limits: {},
					saved: null,
					stopped: "clubLimits",
				},
			}),
		],
	});
	const [row] = await rows("Te toca responder");
	expect(row).toContain("Los límites del club frenan a bo");
	expect(row).not.toContain("otro límite");
});
