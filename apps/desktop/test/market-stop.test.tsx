import {
	type Role,
	type SeasonStop,
	STAFF_ATTRIBUTES,
	staffMember,
} from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { currency } from "../src/renderer/settings/currency";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { plain } from "./open-market";
import { inNovember, offer, request } from "./seed-market";
import { withViews } from "./with-views";

// The stops of the market (plan 17, P8 and P9; #1743), with the real core: one
// dialog for everything of the day, which says how long is left and what is
// lost if nothing is done.

vi.setConfig({ testTimeout: 60_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	currency.set("usd");
	setViewportHeight(720);
});

const careers = careersCore();
type Opened = Awaited<ReturnType<typeof openCareer>>;

const NAMES = {
	opens: /^Se abre el mercado/,
	last: /^Último día de mercado/,
	news: /^Novedades del mercado/,
};
const stopOf = (name: RegExp) => screen.findByRole("dialog", { name });
const textOf = (element: Element) => plain(element.textContent);
/** The board meets first when a season starts. */
async function pastMeeting({ user, next }: Opened) {
	await next();
	const board = await screen.findByRole("dialog");
	await user.click(within(board).getAllByRole("button").at(-1) as HTMLElement);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

/** The career rests on day 4, on which the market of its league closes. */
async function onLastDay(
	market: object,
	stop?: Extract<SeasonStop, { kind: "lastDay" }>,
) {
	const id = inNovember(careers);
	for (const day of [-38, -31, -24, -17, -10, -3, 4])
		careers.send(id, "season.playDay", { day });
	careers.edit(id, (state) => {
		Object.assign(state.market, market);
		// No other club wants the user: only the market waits.
		state.offers = [];
	});
	const apis = careers.apis();
	if (stop) {
		const { missing = [] } = stop;
		const isGone = (role: Role) => missing.includes(role);
		withViews(apis, {
			"season.overview": (view) => ({ ...view, stops: [stop] }),
			"content.database": (view) => ({
				...view,
				players: view.players.map((player) =>
					player.team === "forge" && isGone(player.role)
						? { ...player, team: null }
						: player,
				),
			}),
		});
	}
	const opened = await openCareer({ ...careers, apis: () => apis });
	return opened;
}

describe("the market opens", () => {
	test("with the days left, the money, whose contract ends and who is free", async () => {
		inNovember(careers);
		const opened = await openCareer(careers);
		const { user, next, router } = opened;
		await pastMeeting(opened);
		await next();
		const dialog = await stopOf(NAMES.opens);
		const view = within(dialog);
		expect(textOf(dialog)).toMatch(/Quedan 49 días/);
		expect(textOf(dialog)).toMatch(/Cierra el 5 ene/);
		expect(textOf(dialog)).toMatch(/\d M\$ para fichar/);
		expect(textOf(dialog)).toMatch(/\$ para sueldos/);
		const ends = await view.findByRole("list", { name: /^Acaban contrato/ });
		const free = view.getByRole("list", {
			name: "Los mejores libres de tu región",
		});
		expect(within(free).getAllByRole("button").length).toBeGreaterThan(0);
		expect(within(ends).getAllByRole("button").length).toBeGreaterThan(0);
		expect(textOf(dialog)).toMatch(/\d+ ?puestos de staff vacíos/);
		// A face opens its card on the contract, over the stop.
		const [first] = within(free).getAllByRole("button");
		await user.click(first as HTMLElement);
		await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(2));
		await user.keyboard("{Escape}");
		await user.click(
			await view.findByRole("button", { name: "Ir al mercado" }),
		);
		expect(router.state.location.pathname).toBe("/carrera/mercado");
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	test("it leads to the contracts of the squad", async () => {
		inNovember(careers);
		const opened = await openCareer(careers);
		await pastMeeting(opened);
		await opened.next();
		await opened.user.click(
			await within(await stopOf(NAMES.opens)).findByRole("button", {
				name: "Ver contratos",
			}),
		);
		expect(
			await screen.findByRole("radio", { name: "Contratos", checked: true }),
		).toBeTruthy();
	});

	test("someone of the staff can be replaced from there, and the stop goes", async () => {
		const ana = staffMember.parse({
			id: "ana",
			team: "forge",
			name: "Ana",
			knownRole: { role: "headCoach" },
			attributes: Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, 50])),
			nationality: "ES",
			languages: ["es"],
		});
		const id = inNovember(careers, [ana]);
		careers.edit(id, (state) => {
			for (const signed of state.contracts)
				if ("staff" in signed) Object.assign(signed, { untilSeason: 2027 });
		});
		const opened = await openCareer(careers);
		const { user, router } = opened;
		await pastMeeting(opened);
		await opened.next();
		const ends = await within(await stopOf(NAMES.opens)).findByRole("list", {
			name: /^Acaban contrato/,
		});
		await user.click(within(ends).getByRole("button", { name: /^Ana/ }));
		const card = await screen.findByRole("dialog", { name: /^Ficha de/ });
		await user.click(
			await within(card).findByRole("button", { name: "Despedir" }),
		);
		await user.click(
			await within(card).findByRole("button", { name: "Elegir sustituto" }),
		);
		expect(router.state.location.pathname).toBe("/carrera/staff");
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	test("once: closed, «Continuar» goes on", async () => {
		inNovember(careers);
		const opened = await openCareer(careers, "en-US");
		const { user, next, sidebar } = opened;
		await pastMeeting(opened);
		await next();
		const dialog = await stopOf(/^The market opens/);
		expect(textOf(dialog)).toMatch(/49 days left/);
		await user.click(within(dialog).getByRole("button", { name: "Close" }));
		expect(sidebar.getByText(/Nov 17, 2026/)).toBeTruthy();
		await next();
		await waitFor(() => expect(sidebar.queryByText(/Nov 17/)).toBeNull());
	});
});

test("an offer that comes on the way is news, with its deadline still to come", async () => {
	const id = inNovember(careers);
	careers.edit(id, (state) =>
		Object.assign(state.market, {
			negotiations: [offer({ season: 2027, player: "forge-top" })],
		}),
	);
	const apis = careers.apis();
	withViews(apis, {
		"season.overview": ({ stops = [], ...view }) => ({
			...view,
			stops: view.today === -45 ? [] : stops,
		}),
	});
	const opened = await openCareer({ ...careers, apis: () => apis });
	await pastMeeting(opened);
	await opened.next();
	const dialog = await stopOf(NAMES.news);
	expect(textOf(dialog)).toMatch(/Quedan 42 días/);
	const fresh = await within(dialog).findByRole("region", { name: "Lo nuevo" });
	expect(textOf(fresh)).toMatch(/Emberjaw Top/);
	expect(textOf(dialog)).not.toMatch(/se pierde/);
});

describe("the last day", () => {
	test("what waits for the user comes with what is lost without an answer", async () => {
		const opened = await onLastDay({
			negotiations: [offer({ season: 2027, player: "forge-top" })],
			requests: [request({ player: "forge-mid", kind: "renew", until: 4 })],
		});
		await pastMeeting(opened);
		await opened.next();
		const dialog = await stopOf(NAMES.last);
		expect(textOf(dialog)).toMatch(/Cierra hoy/);
		const due = await within(dialog).findByRole("region", {
			name: "Ofertas que acaban hoy",
		});
		const asked = within(dialog).getByRole("region", {
			name: "Peticiones que acaban hoy",
		});
		expect(textOf(due)).toMatch(/Emberjaw Top/);
		expect(textOf(due)).toMatch(/Sin respuesta, la oferta se pierde/);
		expect(textOf(asked)).toMatch(/pide renovar/);
		expect(textOf(asked)).toMatch(/Sin respuesta, cuenta como un no/);
		// Its row opens the card on the offer.
		await opened.user.click(
			within(due).getByRole("button", { name: /Emberjaw Top/ }),
		);
		await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(2));
	});

	// The same matters wait in the stop, in the mail and in Home (#2123).
	test.each(["the stop", "the mail", "Home"])(
		"what is answered from %s waits nowhere else",
		async (place) => {
			const opened = await onLastDay({
				// He would not go, so a no does not upset him.
				negotiations: [
					offer({ season: 2027, player: "forge-top", salary: 20_000 }),
				],
				requests: [request({ player: "forge-mid", kind: "renew", until: 4 })],
			});
			const { user, next, sidebar } = opened;
			const main = () => within(screen.getByRole("main"));
			const go = async (name: RegExp) => {
				await user.click(sidebar.getByRole("button", { name }));
				await main().findByRole("heading", { level: 1, name });
			};
			const mailCount = () =>
				sidebar.getByRole("button", { name: /^Correo/ }).textContent;
			const due = (name: RegExp) => screen.queryByRole("region", { name });
			await pastMeeting(opened);
			expect(mailCount()).toBe("Correo2");
			if (place === "the stop") {
				await next();
				await stopOf(NAMES.last);
			}
			for (const [who, notice, part, no, left] of [
				[
					/Emberjaw/,
					/^Shoal ofrece/,
					/^Ofertas que acaban hoy/,
					"Rechazar",
					"Correo1",
				],
				[
					/Kilnara/,
					/^Kilnara/,
					/^Peticiones que acaban hoy/,
					"Negarse",
					"Correo",
				],
			] as const) {
				if (place === "the stop") {
					const region = await screen.findByRole("region", { name: part });
					await user.click(within(region).getByRole("button", { name: who }));
				} else {
					if (place === "Home") {
						await go(/^Inicio$/);
						const notices = within(
							await main().findByRole("list", { name: "Avisos" }),
						);
						await user.click(notices.getByRole("button", { name: notice }));
					} else await go(/^Correo/);
					const message = within(await screen.findByRole("article"));
					expect(message.getByRole("heading").textContent).toMatch(who);
					await user.click(message.getByRole("button"));
				}
				await user.click(await screen.findByRole("button", { name: no }));
				await waitFor(() => expect(mailCount()).toBe(left));
				await user.keyboard("{Escape}");
				await waitFor(() => expect(due(part)).toBeNull());
			}
			if (place === "the stop") {
				const stop = within(await stopOf(NAMES.last));
				await user.click(stop.getByRole("button", { name: "Cerrar" }));
			} else {
				// With nothing left the last day does not stop: the career goes on.
				const day = () =>
					screen.getByRole("complementary").querySelector("time")?.dateTime;
				const before = day();
				await next();
				await waitFor(() => expect(day()).not.toBe(before), {
					timeout: 20_000,
				});
				expect(screen.queryByRole("dialog", { name: NAMES.last })).toBeNull();
			}
			await go(/^Inicio$/);
			expect(main().queryByText(/ofrece|(pide|quiere) renovar/)).toBeNull();
			await go(/^Correo/);
			expect(main().getByText("Nada espera tu respuesta")).toBeTruthy();
		},
	);

	test("short of a position it says who, and «Continuar» is off with the reason", async () => {
		const opened = await onLastDay(
			{},
			{ kind: "lastDay", id: "4", missing: ["mid"], blocked: true },
		);
		const { sidebar, user, router } = opened;
		const button = await sidebar.findByRole("button", { name: "Continuar" });
		await waitFor(() =>
			expect(button.getAttribute("aria-disabled")).toBe("true"),
		);
		const reason = document.getElementById(
			button.getAttribute("aria-describedby") ?? "",
		);
		expect(reason?.textContent).toBe(
			"Te falta alguien en Mid. Ficha a alguien para continuar.",
		);
		// «Continuar» cannot bring it: it comes by itself.
		const dialog = await stopOf(NAMES.last);
		expect(textOf(dialog)).toMatch(/Sin alguien en Mid no puedes continuar/);
		const five = within(dialog).getByRole("list", { name: "Tus titulares" });
		expect(within(five).getAllByRole("listitem")).toHaveLength(5);
		expect(within(five).getByText("Falta")).toBeTruthy();
		await user.click(
			within(dialog).getByRole("button", { name: "Buscar en el mercado" }),
		);
		expect(router.state.location.pathname).toBe("/carrera/mercado");
		expect(await screen.findByRole("table")).toBeTruthy();
		expect(router.state.location.search).toMatchObject({ role: "mid" });
	});

	test("with somebody on the way it can go on", async () => {
		const { sidebar } = await onLastDay(
			{},
			{ kind: "lastDay", id: "4", missing: ["mid"] },
		);
		const button = await sidebar.findByRole("button", { name: "Continuar" });
		expect(button.getAttribute("aria-disabled")).not.toBe("true");
	});

	test("a club taken on its closing day without a position says so at once", async () => {
		const id = inNovember(careers);
		for (const day of [-38, -31, -24, -17, -10, -3, 4])
			careers.send(id, "season.playDay", { day });
		careers.edit(id, (state) => {
			state.offers = [
				{ offerId: "offer-1", team: "shoal", expires: 300, kind: "vacancy" },
			];
		});
		const apis = careers.apis();
		const send = apis.core.send.getMockImplementation();
		let isTaken = false;
		apis.core.send.mockImplementation(async (command) => {
			isTaken ||= command.kind === "career.acceptOffer";
			return (await send?.(command)) as never;
		});
		// No club of the content is short: the core's tests cover how one is.
		withViews(apis, {
			"season.overview": (view) => ({
				...view,
				stops: isTaken
					? [{ kind: "lastDay", id: "4", missing: ["mid"], blocked: true }]
					: [],
			}),
		});
		const { user } = await openCareer({ ...careers, apis: () => apis });
		await user.click(
			await screen.findByRole("button", { name: /te ofrece su banquillo/ }),
		);
		await user.click(
			await within(await screen.findByRole("article")).findByRole("button"),
		);
		await user.click(
			await screen.findByRole("button", { name: /^Aceptar la/ }),
		);
		await user.click(screen.getByRole("button", { name: "Aceptar oferta" }));
		const board = await stopOf(/directiva/);
		expect(screen.queryByRole("dialog", { name: NAMES.last })).toBeNull();
		await user.click(
			within(board).getAllByRole("button").at(-1) as HTMLElement,
		);
		expect(textOf(await stopOf(NAMES.last))).toMatch(
			/Sin alguien en Mid no puedes continuar/,
		);
	});
});
