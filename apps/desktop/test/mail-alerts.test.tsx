import type { CareerOverview, WaitingMail } from "@rift-legends/contracts";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AlertList } from "../src/renderer/careers/home/alerts";
import { useMailAlerts } from "../src/renderer/careers/home/mail-alerts";
import { currency } from "../src/renderer/settings/currency";
import { renderInLocale } from "./render-in-locale";

// Plan 56, E2 and E5 (#2121): Inicio tells each message of the mail in one
// alert, as the core orders them, with who, how much and until when.

const navigate = vi.fn();
vi.mock("@tanstack/react-router", async (original) => ({
	...(await original<typeof import("@tanstack/react-router")>()),
	useNavigate: () => navigate,
}));

afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	currency.set("usd");
	vi.clearAllMocks();
});

const NAMES: Record<string, string> = {
	a: "Emberjaw",
	b: "Kilnara",
	c: "Ruvo",
	kit: "Kit",
	forge: "Forge",
	shoal: "Shoal",
};
const nameOf = (id: string) => NAMES[id] ?? id;
/** Where every notice leads: its message in the mail (#2123). */
const messageOf = (id: string) => ({
	to: "/carrera/correo",
	search: { message: id },
});

interface Shown {
	mail: readonly object[];
	extended?: { player: string; handle: string }[];
}
function Alerts({ mail, extended = [] }: Shown) {
	const home = { team: "forge", year: 2028, extended };
	const alerts = useMailAlerts(mail as unknown as WaitingMail, {
		home: home as unknown as CareerOverview,
		teamName: nameOf,
		nameOf,
	});
	return <AlertList alerts={alerts} />;
}

async function show(shown: Shown, locale = "es-ES") {
	await renderInLocale(<Alerts {...shown} />, locale);
	return screen
		.queryAllByRole("listitem")
		.map(({ textContent }) => textContent?.replace(/\u00a0|\u202f/g, " "));
}

const requests = (asks: string, players: string[], day = 27) => ({
	kind: "requests",
	id: `requests-${asks}-${day}`,
	asks,
	players,
	day,
});
const offers = (clubs: number, clause = false) => ({
	kind: "offers",
	id: "offers-a",
	player: "a",
	club: "shoal",
	fee: 610_000,
	clause,
	offers: Array.from({ length: clubs }, (_, at) => `offer-${at}`),
	day: 27,
});
const counter = (by: string, person: object, club: string | null) => ({
	kind: "counter",
	id: `counter-${by}`,
	offerId: "mine",
	by,
	amount: 490_000,
	club,
	day: null,
	...person,
});

test.each([
	[
		"es-ES",
		"Avisos",
		[
			"Emberjaw pide renovar Hasta el 28 ene",
			"Kilnara pide jugar más Hasta el 28 ene",
			"Ruvo pide salir Hasta el 31 mar",
		],
	],
	[
		"en-US",
		"Alerts",
		[
			"Emberjaw asks to renew Until Jan 28",
			"Kilnara asks to play more Until Jan 28",
			"Ruvo asks to leave Until Mar 31",
		],
	],
])("in %s, what one player asks for", async (locale, title, lines) => {
	const mail = [
		requests("renew", ["a"]),
		requests("minutes", ["b"]),
		requests("leave", ["c"], 90),
	];
	expect(await show({ mail }, locale)).toEqual(lines);
	expect(screen.getByRole("status")).toBeDefined();
	expect(screen.getByRole("list", { name: title })).toBeDefined();
	// The whole notice is the button, and it opens its message.
	const button = screen.getByRole("button", { name: lines[1] as string });
	await userEvent.click(button);
	expect(navigate).toHaveBeenCalledWith(messageOf("requests-minutes-27"));
});

test.each([
	[
		"es-ES",
		"3 jugadores piden renovar Emberjaw, Kilnara y Ruvo Hasta el 28 ene",
	],
	["en-US", "3 players ask to renew Emberjaw, Kilnara, and Ruvo Until Jan 28"],
])("in %s, the same request names everyone", async (locale, line) => {
	const mail = [requests("renew", ["a", "b", "c"])];
	expect(await show({ mail }, locale)).toEqual([line]);
	await userEvent.click(screen.getByRole("button"));
	expect(navigate).toHaveBeenCalledWith(messageOf("requests-renew-27"));
});

test("two who ask for the same are named, as in the mail", async () => {
	const mail = [requests("renew", ["a", "b"])];
	expect(await show({ mail })).toEqual([
		"Emberjaw y Kilnara piden renovar Hasta el 28 ene",
	]);
});

test("who stays by himself and asks for something is one notice", async () => {
	const extended = [{ player: "a", handle: "Emberjaw" }];
	expect(await show({ mail: [requests("renew", ["a"])], extended })).toEqual([
		"Emberjaw sigue un año más Cobra lo mismo y quiere renovar. Hasta el 28 ene",
	]);
});

test.each([
	[1, false, "Shoal ofrece 0,61 M$ por Emberjaw Hasta el 28 ene"],
	[
		2,
		false,
		"Shoal ofrece 0,61 M$ por Emberjaw Otro club también ha hecho una oferta Hasta el 28 ene",
	],
	[
		3,
		true,
		"Shoal paga la cláusula de Emberjaw Otros 2 clubes también han hecho ofertas Hasta el 28 ene",
	],
])(
	"the offers of %i clubs for a player are one notice",
	async (clubs, clause, line) => {
		expect(await show({ mail: [offers(clubs, clause)] })).toEqual([line]);
		await userEvent.click(screen.getByRole("button"));
		expect(navigate).toHaveBeenCalledWith(messageOf("offers-a"));
	},
);

test("who asks for more in the user's offers, without a day", async () => {
	const mail = [
		counter("club", { player: "a" }, "shoal"),
		counter("player", { player: "b" }, null),
		counter("staff", { staff: "kit" }, "shoal"),
	];
	expect(await show({ mail })).toEqual([
		"Shoal pide 0,49 M$ por Emberjaw",
		"Kilnara pide 490.000 $ al año",
		"Kit pide 490.000 $ al año",
	]);
	await userEvent.click(screen.getByRole("button", { name: /^Kit/ }));
	expect(navigate).toHaveBeenCalledWith(messageOf("counter-staff"));
});

const benches = (count: number) =>
	Array.from({ length: count }, (_, at) => ({
		kind: "bench",
		id: `bench-${at}`,
		offerId: `bench-${at}`,
		club: `club ${at}`,
		day: at,
	}));

// Four places: the number in the sidebar says how many more there are.
test.each([
	[0, 0],
	[4, 4],
	[5, 4],
	[12, 4],
])("of %i messages, the first %i", async (count, told) => {
	expect(await show({ mail: benches(count) })).toEqual(
		Array.from({ length: told }, (_, at) =>
			expect.stringMatching(new RegExp(`club ${at} te ofrece su banquillo`)),
		),
	);
});
