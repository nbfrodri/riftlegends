import type { SavedMarket } from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { seenMail } from "../src/renderer/careers/seen-marks";
import { currency } from "../src/renderer/settings/currency";
import { mySeries } from "../src/renderer/settings/my-series";
import { careersCore, type SavedState } from "./careers-core";
import { kept, objective, waiting, withMail } from "./mail-kit";
import { openCareer } from "./open-career";
import { careerWith, inNovember, offer, request } from "./seed-market";
import { withView } from "./with-view";

// Plan 56, U1 to U4 (#2123): the message open, what waits for an answer and
// what is to read, and how each one leads to where it is answered.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	seenMail.set({});
	currency.set("usd");
	mySeries.set("stop");
	setViewportHeight(720);
});

const careers = careersCore();
type Career = Awaited<ReturnType<typeof openCareer>>;

const plain = (text: string | null | undefined) =>
	(text ?? "").replace(/[\u00a0\u202f]/g, " ").trim();
const texts = {
	"es-ES": { mail: /^Correo/, waits: /Esperan/, read: "Para leer" },
	"en-US": { mail: /^Mail/, waits: /Waiting/, read: "To read" },
};
type Locale = keyof typeof texts;

async function goToMail({ user, sidebar }: Career, locale: Locale = "es-ES") {
	const { mail } = texts[locale];
	await user.click(await sidebar.findByRole("button", { name: mail }));
	await screen.findByRole("heading", { level: 1, name: mail });
	await screen.findAllByRole("heading", { level: 2 });
}

/** The section with a mail that the core is made to tell. */
async function openMail(
	mail: Parameters<typeof withMail>[1],
	{
		locale = "es-ES" as Locale,
		seen = undefined as number | undefined,
		edit = (_: SavedState) => {},
	} = {},
) {
	const [id = ""] = careers.create({ name: "Forge" });
	careers.edit(id, edit);
	const apis = careers.apis();
	withMail(apis, mail);
	const career = await openCareer({ ...careers, apis: () => apis }, locale);
	// Opening it takes back a mark past its last fact (G6).
	if (seen !== undefined) seenMail.set({ [id]: seen });
	await goToMail(career, locale);
	return { ...career, id };
}
/** The section of a career with this in its market. */
async function openSeeded(seed: (state: SavedState) => Partial<SavedMarket>) {
	careerWith(careers, seed);
	const career = await openCareer(careers);
	await goToMail(career);
	return career;
}

const opened = () => screen.getByRole("article");
const title = () =>
	within(opened()).getByRole("heading", { level: 2 }).textContent;
const list = (name: string | RegExp) => screen.queryByRole("list", { name });
const rows = (name: string | RegExp) => {
	const found = list(name);
	return found ? within(found).getAllByRole("button") : [];
};
const said = (name: string | RegExp) =>
	rows(name).map((row) => {
		const copy = row.cloneNode(true) as HTMLElement;
		for (const hidden of copy.querySelectorAll("[aria-hidden]"))
			hidden.remove();
		return plain(copy.textContent).replace(/\s+/g, " ");
	});
const act = (name: string) =>
	within(opened()).getByRole("button", { name }) as HTMLButtonElement;

const NORMAL = {
	waiting: [
		waiting.offers("forge-mid", 27),
		waiting.requests("renew", ["forge-top", "forge-bot"], 40),
	],
	kept: [
		objective(900),
		kept("bench", 500, { club: "nightjar", outcome: "expired" }),
	],
};

test.each([
	[
		"es-ES",
		"2 esperan tu respuesta",
		["Shoal quiere a Kilnara", "Emberjaw y Ruvo piden renovar"],
		/objetivo cumplido Cumplido 3 ene$/,
		"Nightjar te ofreció su banquillo Caducó 3 ene",
	],
	[
		"en-US",
		"2 waiting for your answer",
		["Shoal wants Kilnara", "Emberjaw and Ruvo ask to renew"],
		/objective met Met Jan 3$/,
		"Nightjar wanted you as manager Expired Jan 3",
	],
] as const)(
	"in %s, the most urgent is open and the rest go in two lists",
	async (locale, count, titles, first, second) => {
		await openMail(NORMAL, { locale });
		const { waits, read } = texts[locale];
		expect(
			plain(
				screen.getByRole("heading", { level: 1 }).parentElement?.textContent,
			),
		).toContain(count);
		expect(title()).toBe(titles[0]);
		expect(said(waits)).toEqual(
			titles.map((name) =>
				expect.stringMatching(new RegExp(`^${name} \\d+ (días|days)$`)),
			),
		);
		expect(said(read)).toEqual([expect.stringMatching(first), second]);
		expect(rows(waits)[0]?.getAttribute("aria-current")).toBe("true");
	},
);

test("the sidebar says how many wait, and nothing without any", async () => {
	const { sidebar } = await openMail(NORMAL);
	const button = sidebar.getByRole("button", {
		name: "Correo, 2 esperan tu respuesta",
	});
	expect(button.textContent).toBe("2Correo");
	cleanup();
	const { sidebar: quiet } = await openMail({ kept: NORMAL.kept });
	expect(quiet.getByRole("button", { name: "Correo" }).textContent).toBe(
		"Correo",
	);
});

test("with nothing pending, the last one to read is open", async () => {
	await openMail({ kept: NORMAL.kept });
	expect(screen.getByText("Nada espera tu respuesta")).toBeTruthy();
	expect(list(/Esperan/)).toBeNull();
	expect(title()).toMatch(/objetivo cumplido$/);
	expect(rows("Para leer")).toHaveLength(2);
});

test("an empty mailbox says who will write", async () => {
	await openMail({});
	expect(
		screen.getByRole("heading", {
			level: 2,
			name: "Aún no te ha escrito nadie",
		}),
	).toBeTruthy();
	expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(4);
	expect(screen.queryByRole("article")).toBeNull();
	expect(list("Para leer")).toBeNull();
});

test("the one picked opens, and stays open on coming back to it", async () => {
	const { user, router } = await openMail(NORMAL);
	const row = rows("Para leer")[1] as HTMLElement;
	await user.click(row);
	expect(title()).toBe("Nightjar te ofreció su banquillo");
	expect(within(opened()).getByText("Caducó")).toBeTruthy();
	expect(row.getAttribute("aria-current")).toBe("true");
	expect(document.activeElement).toBe(row);
	await user.click(act("Ver club"));
	await screen.findByRole("heading", { level: 1, name: "Nightjar" });
	router.history.back();
	await waitFor(() => expect(title()).toBe("Nightjar te ofreció su banquillo"));
});

describe("what is new", () => {
	const mail = { ...NORMAL, news: { "offers-forge-mid": 950 } };

	test("is so until the section opens, and says it", async () => {
		const { id } = await openMail(mail, { seen: 800 });
		expect(said(/Esperan/)[0]).toMatch(/ Nuevo$/);
		expect(said("Para leer")).toEqual([
			expect.stringMatching(/ Nuevo$/),
			expect.not.stringMatching(/Nuevo/),
		]);
		expect(seenMail.get()).toEqual({ [id]: 1_000 });
	});

	test("is nothing without a mark, and leaves one", async () => {
		const { id } = await openMail(mail);
		expect(screen.queryByText("Nuevo")).toBeNull();
		expect(seenMail.get()).toEqual({ [id]: 1_000 });
	});
});

test("the club that was managed then goes with its messages", async () => {
	await openMail({
		kept: [
			kept("bench", 9, {
				club: "nightjar",
				outcome: "declined",
				team: "shoal",
			}),
			kept("bench", 8, { club: "nightjar", outcome: "declined" }),
		],
	});
	const [old, own] = rows("Para leer") as [HTMLElement, HTMLElement];
	expect(within(old).getByRole("img", { name: "Shoal" })).toBeTruthy();
	expect(within(own).queryByRole("img", { name: "Forge" })).toBeNull();
	expect(within(opened()).getByRole("img", { name: "Shoal" })).toBeTruthy();
});

test("the crest of that club is seen once in a row that it already draws", async () => {
	await openMail({ kept: [{ ...objective(9), team: "shoal" }] });
	const [row] = rows("Para leer") as [HTMLElement];
	const own = within(row).getByRole("img", { name: "Shoal" });
	expect(own.closest(".sr-only")).toBeTruthy();
});

test("an objective shows the five of the club, whose names are not written", async () => {
	await openMail({ kept: [objective(9)] });
	const five = within(opened()).getAllByRole("img", { name: /^Retrato de / });
	expect(five).toHaveLength(5);
	expect(within(opened()).getByRole("img", { name: /Kilnara/ })).toBeTruthy();
	expect(within(opened()).queryByText("Kilnara")).toBeNull();
});

test("a message of an earlier season says its year", async () => {
	await openMail({
		kept: [
			kept("bench", 9, { club: "nightjar", outcome: "declined", year: 2025 }),
		],
	});
	expect(said("Para leer")[0]).toMatch(/3 ene 2025$/);
	cleanup();
	await openMail(
		{
			kept: [
				kept("bench", 9, { club: "nightjar", outcome: "declined", year: 2025 }),
			],
		},
		{ locale: "en-US" },
	);
	expect(said("To read")[0]).toMatch(/Jan 3, 2025$/);
});

test("the days of the offseason say their year only if it is another", async () => {
	const ended = (change: object) =>
		kept("bench", 9, { club: "nightjar", outcome: "declined", ...change });
	// In January, a day of the November before, of the same season.
	await openMail({ kept: [ended({ day: -30 })] });
	expect(said("Para leer")[0]).toMatch(/2 dic 2025$/);
	cleanup();
	// In November, with the next season open: that day, and one of the last.
	inNovember(careers);
	const apis = careers.apis();
	withMail(apis, {
		kept: [
			ended({ year: 2027, day: -44 }),
			{ ...ended({ year: 2026, day: 199 }), id: "bench@8", position: 8 },
		],
	});
	await goToMail(await openCareer({ ...careers, apis: () => apis }));
	expect(said("Para leer")).toEqual([
		expect.stringMatching(/18 nov$/),
		expect.stringMatching(/19 jul$/),
	]);
});

test("the older ones come a page at a time, with the focus on the first", async () => {
	const page = (from: number) =>
		Array.from({ length: 3 }, (_, at) => objective(from - at));
	const { user } = await openMail({
		kept: page(900),
		older: [page(800), page(700)],
	});
	const more = () => screen.queryByRole("button", { name: "Ver anteriores" });
	expect(rows("Para leer")).toHaveLength(3);
	await user.click(more() as HTMLElement);
	await waitFor(() => expect(rows("Para leer")).toHaveLength(6));
	expect(document.activeElement).toBe(rows("Para leer")[3]);
	await user.click(more() as HTMLElement);
	await waitFor(() => expect(rows("Para leer")).toHaveLength(9));
	expect(more()).toBeNull();
});

describe("a message of an older page", () => {
	const old = kept("bench", 700, { club: "nightjar", outcome: "declined" });
	const older = [[objective(800), objective(790)], [old]];
	async function openOld() {
		const career = await openMail({ kept: [objective(900)], older });
		for (const count of [3, 4]) {
			await career.user.click(
				screen.getByRole("button", { name: "Ver anteriores" }),
			);
			await waitFor(() => expect(rows("Para leer")).toHaveLength(count));
		}
		await career.user.click(rows("Para leer")[3] as HTMLElement);
		expect(title()).toBe("Nightjar te ofreció su banquillo");
		return career;
	}

	test("is open on coming back to it", async () => {
		const { user, router } = await openOld();
		await user.click(act("Ver club"));
		await screen.findByRole("heading", { level: 1, name: "Nightjar" });
		router.history.back();
		await screen.findByRole("article");
		expect(title()).toBe("Nightjar te ofreció su banquillo");
		expect(rows("Para leer")).toHaveLength(4);
	});

	test("is open on coming back once the career has more facts", async () => {
		mySeries.set("simulate");
		const { user, router, sidebar, core } = await openOld();
		withMail({ core }, { kept: [objective(1_000)], older, end: 2_000 });
		// The board meets first; closed, the day is played and Home opens.
		await user.click(sidebar.getByRole("button", { name: "Un día" }));
		await user.click(
			await within(await screen.findByRole("dialog")).findByRole("button", {
				name: "Cerrar",
			}),
		);
		await user.click(sidebar.getByRole("button", { name: "Un día" }));
		await screen.findByRole(
			"heading",
			{ level: 1, name: "Inicio" },
			{ timeout: 20_000 },
		);
		router.history.back();
		await waitFor(() => expect(Object.values(seenMail.get())).toEqual([2_000]));
		await waitFor(() => expect(rows("Para leer")).toHaveLength(4));
		expect(title()).toBe("Nightjar te ofreció su banquillo");
	});
});

test("without a club, nothing of the former one is offered", async () => {
	const players = ["forge-top", "forge-bot"].map((player) => ({
		player,
		outcome: "left",
	}));
	const { user } = await openMail(
		{
			kept: [
				kept("requests", 90, { asks: "renew", players }),
				kept("poached", 80, { staff: "kit", club: "shoal", fee: 420_000 }),
			],
		},
		{
			edit: (state) => {
				state.sacked = { season: 2026, reason: "repeated" };
			},
		},
	);
	for (const row of rows("Para leer")) {
		await user.click(row);
		expect(within(opened()).queryByRole("button")).toBeNull();
		expect(within(row).getByRole("img", { name: "Forge" })).toBeTruthy();
	}
});

describe("the offers of several clubs that are over", () => {
	const ended = (...outcomes: string[]) =>
		openMail({
			kept: [
				kept("offers", 90, {
					player: "forge-mid",
					offers: outcomes.map((outcome, at) => ({
						club: ["shoal", "breakwater"][at],
						fee: 900_000 - at * 100_000,
						clause: false,
						outcome,
					})),
				}),
			],
		});
	const clubs = () =>
		within(within(opened()).getByRole("list"))
			.getAllByRole("listitem")
			.map((item) => plain(item.textContent).replace(/\s+/g, " "));

	test("say how each one ended", async () => {
		await ended("refused", "expired");
		expect(clubs()).toEqual([
			expect.stringMatching(/0,90 M\$ ?La rechazaste$/),
			expect.stringMatching(/0,80 M\$ ?Caducó$/),
		]);
		// No end is the one of both, so neither the row nor the message has it.
		expect(said("Para leer")[0]).not.toMatch(/rechazaste|Caducó/);
		expect(within(opened()).getAllByText("La rechazaste")).toHaveLength(1);
	});

	test("say it of the message if he was sold, or if all ended the same", async () => {
		await ended("sold", "left");
		expect(said("Para leer")[0]).toMatch(/Vendido/);
		cleanup();
		await ended("expired", "expired");
		expect(said("Para leer")[0]).toMatch(/Caducó/);
	});
});

test("the reader hears each message that opens, from the same place", async () => {
	const { user } = await openMail(NORMAL);
	const live = opened().querySelector("[aria-live]");
	for (const row of [...rows(/Esperan/), ...rows("Para leer")]) {
		await user.click(row);
		expect(opened().querySelector("[aria-live]")).toBe(live);
		expect(live?.textContent).toContain(title());
	}
});

test("what the core cannot tell is an error, not an empty mailbox", async () => {
	careers.create({ name: "Forge" });
	const apis = careers.apis();
	const query = apis.core.query.getMockImplementation();
	apis.core.query.mockImplementation(async (sent) =>
		sent.kind === "career.keptMail"
			? ({ ok: false, error: { code: "internal-error" } } as never)
			: (query?.(sent) as never),
	);
	const { user, sidebar } = await openCareer({ ...careers, apis: () => apis });
	await user.click(sidebar.getByRole("button", { name: /^Correo/ }));
	await screen.findByRole("alert");
	expect(screen.queryByText("Aún no te ha escrito nadie")).toBeNull();
});

describe("a message opens where it is answered", () => {
	const contract = async () =>
		(
			(await screen.findByRole("radio", {
				name: "Contrato",
			})) as HTMLInputElement
		).checked;

	test("an offer, in the player's contract", async () => {
		const { user } = await openSeeded(() => ({
			negotiations: [offer({ fee: 610_000 })],
		}));
		expect(title()).toBe("Shoal quiere a forge sub");
		expect(plain(opened().textContent)).toContain("0,61 M$por el traspaso");
		expect(plain(opened().textContent)).toContain("Hasta el 5 ene");
		for (const answer of ["Vender", "Rechazar", "Pedir más"])
			expect(screen.queryByRole("button", { name: answer })).toBeNull();
		await user.click(act("Ver la oferta"));
		expect(await contract()).toBe(true);
		await user.keyboard("{Escape}");
		expect(document.activeElement).toBe(act("Ver la oferta"));
	});

	test("the offers of several clubs, each with its figure", async () => {
		await openSeeded(() => ({
			negotiations: [
				offer({ fee: 610_000 }),
				offer({ from: "breakwater", fee: 900_000 }),
			],
		}));
		expect(title()).toBe("2 clubes quieren a forge sub");
		const clubs = within(within(opened()).getByRole("list"));
		expect(
			clubs
				.getAllByRole("listitem")
				.map((item) => [
					within(item).getByRole("img").getAttribute("aria-label"),
					plain(item.textContent),
				]),
		).toEqual([
			["Breakwater", expect.stringMatching(/0,90 M\$$/)],
			["Shoal", expect.stringMatching(/0,61 M\$$/)],
		]);
	});

	test("a clause that is paid says so", async () => {
		await openMail({
			waiting: [waiting.offers("forge-mid", 27, { clause: true })],
		});
		expect(title()).toBe("Shoal paga la cláusula de Kilnara");
	});

	test("who asks for more, with what was offered", async () => {
		await openSeeded(() => ({
			negotiations: [
				offer({
					from: "forge",
					to: "shoal",
					player: "shoal-sub",
					fee: 900_000,
					salary: 20_000,
					status: "open",
					asks: { by: "player", amount: 273_216 },
				}),
			],
		}));
		expect(title()).toBe("shoal sub pide más sueldo");
		expect(plain(opened().textContent)).toMatch(
			/Tu oferta era de 20\.000 \$ al año\. Quedan 2 rondas/,
		);
		expect(act("Seguir negociando")).toBeTruthy();
	});

	test("someone of the staff, in the market's talks", async () => {
		const { user, router } = await openMail({
			waiting: [waiting.counter({ staff: "kit" })],
		});
		expect(title()).toBe("kit pide más sueldo");
		await user.click(act("Seguir negociando"));
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/carrera/mercado"),
		);
		expect(router.state.location.search).toMatchObject({ view: "talks" });
	});

	test("one request, in the player's contract; several, in the squad's", async () => {
		const { user, router } = await openMail({
			waiting: [
				waiting.requests("leave", ["forge-mid"], 27),
				waiting.requests(
					"renew",
					["forge-top", "forge-bot", "forge-jungle"],
					40,
				),
			],
		});
		expect(title()).toBe("Kilnara pide salir");
		await user.click(act("Ver su contrato"));
		expect(await contract()).toBe(true);
		await user.keyboard("{Escape}");
		await user.click(rows(/Esperan/)[1] as HTMLElement);
		expect(title()).toBe("3 jugadores piden renovar");
		await user.click(act("Ver sus contratos"));
		const contracts = await screen.findByRole("radio", { name: "Contratos" });
		expect((contracts as HTMLInputElement).checked).toBe(true);
		expect(router.state.location.pathname).toBe("/carrera/plantilla");
	});

	test("another club's job, in the offers, and the focus comes back to the mail", async () => {
		const [id = ""] = careers.create({ name: "Forge" });
		careers.edit(id, (state) => {
			state.offers = ["shoal", "nightjar"].map((team) => ({
				offerId: `offer-${team}`,
				team,
				expires: 40,
				kind: "vacancy",
			}));
		});
		const career = await openCareer(careers);
		await goToMail(career);
		const { user } = career;
		expect(title()).toMatch(/te ofrece su banquillo$/);
		await user.click(act("Ver la oferta"));
		const dialog = await screen.findByRole("dialog", {
			name: "Ofertas de otros clubes",
		});
		await user.click(
			within(dialog).getAllByRole("button", {
				name: /^Rechazar la oferta/,
			})[0] as HTMLElement,
		);
		await user.click(
			await screen.findByRole("button", { name: "Rechazar oferta" }),
		);
		await waitFor(() =>
			expect(within(dialog).getAllByRole("row")).toHaveLength(2),
		);
		await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
		await waitFor(() => expect(rows(/Esperan/)).toHaveLength(1));
		expect(document.activeElement).toBe(rows(/Esperan/)[0]);
	});
});

describe("U3: answered, the focus goes to the next one", () => {
	/** He would not go, so a no does not upset him. */
	const unwanted = offer({ salary: 20_000 });
	/** Turns down the offer of the message that is open. */
	async function refuse({ user }: Career) {
		await user.click(act("Ver la oferta"));
		await user.click(await screen.findByRole("button", { name: "Rechazar" }));
		await screen.findByText(/^Has rechazado/);
		await user.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	}

	test("that waits, which is now open", async () => {
		const career = await openSeeded(() => ({
			negotiations: [unwanted],
			requests: [request({ player: "forge-mid", kind: "renew", until: 40 })],
		}));
		await refuse(career);
		expect(title()).toBe("Kilnara pide renovar");
		expect(document.activeElement).toBe(rows(/Esperan/)[0]);
		expect(
			career.sidebar.getByRole("button", {
				name: "Correo, 1 espera tu respuesta",
			}),
		).toBeTruthy();
	});

	test("or to the title, if it was the last one", async () => {
		const career = await openSeeded(() => ({ negotiations: [unwanted] }));
		await refuse(career);
		expect(document.activeElement).toBe(
			screen.getByRole("heading", { level: 1, name: "Correo" }),
		);
		expect(screen.getByText("Nada espera tu respuesta")).toBeTruthy();
	});
});

test("U4: «Continuar» stops on the same day with and without the mail", async () => {
	const requests = [request({ player: "forge-mid", kind: "renew", until: 40 })];
	mySeries.set("simulate");
	async function stopOf(readsMail: boolean) {
		careerWith(careers, () => ({ requests }));
		const career = await openCareer(careers);
		if (readsMail) await goToMail(career);
		const day = () =>
			screen.getByRole("complementary").querySelector("time")?.dateTime;
		const before = day();
		// The board meets first; closed, the next one plays.
		await career.next();
		await career.user.click(
			await within(await screen.findByRole("dialog")).findByRole("button", {
				name: "Cerrar",
			}),
		);
		await career.next();
		await waitFor(() => expect(day()).not.toBe(before), { timeout: 20_000 });
		await waitFor(
			() =>
				expect(
					career.sidebar.queryByRole("button", { name: "Parar" }),
				).toBeNull(),
			{ timeout: 20_000 },
		);
		const stop = day();
		cleanup();
		return stop;
	}
	expect(await stopOf(true)).toBe(await stopOf(false));
});

test("the last kinds of message to read say who, what and how it ended", async () => {
	await openMail({
		kept: [
			kept("offers", 90, {
				player: "forge-mid",
				offers: [
					{ club: "shoal", fee: 610_000, clause: false, outcome: "sold" },
				],
			}),
			kept("talks", 80, {
				player: "shoal-mid",
				club: "shoal",
				fee: 0,
				salary: 240_000,
				outcome: "refused",
			}),
			kept("talks", 75, {
				player: "forge-top",
				club: "forge",
				fee: 0,
				salary: 240_000,
				outcome: "signed",
			}),
			kept("requests", 70, {
				asks: "renew",
				players: [
					{ player: "forge-top", outcome: "met" },
					{ player: "forge-mid", outcome: "refused" },
				],
			}),
			kept("poached", 60, { staff: "kit", club: "shoal", fee: 184_000 }),
			kept("ending", 50, {
				over: false,
				players: ["forge-top", "forge-mid"],
				staff: ["kit"],
			}),
		],
	});
	expect(said("Para leer")).toEqual([
		"Shoal quiso a Kilnara Vendido 3 ene",
		expect.stringMatching(/^Tu oferta a .+ No aceptó 3 ene$/),
		"Emberjaw renueva Firmó 3 ene",
		"Emberjaw y Kilnara pidieron renovar Atendiste a 1 3 ene",
		"Shoal paga la cláusula de kit 3 ene",
		"3 de los tuyos acaban contrato 3 ene",
	]);
});

test("without a club, only the jobs offered are in the mail", async () => {
	careers.create({ name: "Forge" });
	const apis = careers.apis();
	withMail(apis, { waiting: [waiting.bench("shoal", 40)] });
	withView(apis, "career.overview", (home) =>
		home
			? { ...home, sacked: { season: 2026, reason: "grave" } as never }
			: home,
	);
	const career = await openCareer({ ...careers, apis: () => apis });
	await goToMail(career);
	expect(title()).toBe("Shoal te ofrece su banquillo");
});
