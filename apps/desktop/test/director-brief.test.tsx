import {
	STAFF_ATTRIBUTES,
	type StaffMember,
	staffMember,
} from "@rift-legends/contracts";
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
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { plain, rowOf } from "./open-market";

// The sporting director's instructions and handing them an operation (plan 30,
// U4; #1621), with the real core. Bo has the post in Forge, the user's club.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	currency.set("usd");
	setViewportHeight(720);
});

const careers = careersCore();
const member = (
	name: string,
	knownRole: StaffMember["knownRole"],
	team = "forge",
) =>
	staffMember.parse({
		id: name.toLowerCase(),
		team,
		name,
		knownRole,
		attributes: Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, 68])),
		nationality: "ES",
		languages: ["es"],
	});
const STAFF = [
	member("Ana", { role: "headCoach" }),
	member("Bo", { role: "assistantCoach" }),
	member("Cy", { role: "analyst" }),
	member("Kit", { role: "psychologist" }),
	member("Boro", { role: "headCoach" }, "shoal"),
];

type Sent = readonly [kind: string, payload: object];
const appoint: Sent = [
	"staff.assign",
	{
		team: "forge",
		post: { role: "sportingDirector" },
		person: "bo",
		swap: false,
	},
];
const instruct = (limits: object): Sent => ["market.instruct", limits];
/** Kit has no club: they think about what they are offered. */
const free: Sent = ["staff.release", { staff: "kit" }];
const toCy: Sent = ["market.delegate", { staff: "cy" }];
const toKit: Sent = [
	"market.delegate",
	{ staff: "kit", post: { role: "psychologist" } },
];

async function openGame(sent: readonly Sent[], locale = "es-ES") {
	const [id = ""] = careers.create({ name: "Forge", staff: STAFF });
	for (const command of sent) careers.send(id, ...command);
	const opened = await openCareer(careers, locale);
	const { user, sidebar } = opened;
	const buttonIn = (name: string | RegExp) =>
		screen.getByRole("button", { name });
	return {
		...opened,
		goTo: (name: string) => user.click(sidebar.getByRole("button", { name })),
		press: async (name: string | RegExp) =>
			user.click(await screen.findByRole("button", { name })),
		isOff: (name: string) =>
			buttonIn(name).getAttribute("aria-disabled") === "true",
		noteOf: (name: string) => {
			const note = buttonIn(name).getAttribute("aria-describedby");
			return plain(note && document.getElementById(note)?.textContent);
		},
		/** The commands of the market, in order. */
		sent: () =>
			opened.core.send.mock.calls
				.map(([command]) => command as { kind: string; payload: unknown })
				.filter(({ kind }) => kind.startsWith("market."))
				.map(({ kind, payload }) => [kind, payload]),
	};
}
type Game = Awaited<ReturnType<typeof openGame>>;

async function openCard(name: string, sent: readonly Sent[], locale?: string) {
	const game = await openGame(sent, locale);
	const es = locale !== "en-US";
	await game.goTo(es ? "Mercado" : "Market");
	await screen.findByRole("table");
	await game.user.click(screen.getByRole("radio", { name: "Staff" }));
	await screen.findByText(name, { selector: "td *" });
	await game.user.click(rowOf(name));
	const dialog = await screen.findByRole("dialog");
	await game.user.click(within(dialog).getByText(es ? "Contrato" : "Contract"));
	await within(dialog).findByRole("region", { name: new RegExp(`^${name}`) });
	return { ...game, text: () => plain(dialog.textContent) };
}

const SALARY = "Sueldo máximo";
const field = (name: string) =>
	screen.getByRole("textbox", { name }) as HTMLInputElement;
const shown = (name: string) => plain(field(name).value);
async function write({ user }: Pick<Game, "user">, name: string, text: string) {
	await user.clear(field(name));
	await user.type(field(name), text);
	await user.tab();
}

describe("handing an operation over", () => {
	test("next to the offer, within limits that start as they were", async () => {
		const card = await openCard("Cy", [appoint, instruct({ years: 3 })]);
		await card.press("Renovar");
		await card.press("Que negocie el director");
		expect(card.text()).toContain("Bo");
		expect(card.text()).toContain("Da un 3,2 % más de lo que piden");
		expect(shown(SALARY)).toBe("Sin límite");
		expect(screen.getByRole("radio", { name: "3" })).toHaveProperty(
			"checked",
			true,
		);
		// Nobody pays a transfer in a renewal.
		expect(
			screen.queryByRole("textbox", { name: "Traspaso máximo" }),
		).toBeNull();
		await write(card, SALARY, "300000");
		await card.press("Encargárselo");
		await screen.findByText(/^Cy firma/);
		expect(card.sent()).toEqual([
			[
				"market.delegate",
				{ staff: "cy", instructions: { maxSalary: 300_000, years: 3 } },
			],
		]);
		// What they kept of the limit (D4).
		expect(card.text()).toMatch(/Bo ha ahorrado \d{3}\.\d{3} \$ al año/);
	});

	test("with nothing new to say, the general limits hold", async () => {
		const card = await openCard("Kit", [appoint, free]);
		await card.press("Ofrecer");
		// The post is the one chosen in the offer.
		await card.user.click(
			await screen.findByRole("combobox", { name: "Puesto" }),
		);
		await card.user.click(
			await screen.findByRole("option", { name: /^Psicólogo/ }),
		);
		await card.press("Que negocie el director");
		expect(card.text()).toContain("Psicólogo");
		// The level does not count with who has no club (D2).
		expect(card.text()).toContain("Da un 10 % más de lo que piden");
		await card.press("Encargárselo");
		await screen.findByText(/Kit se lo piensa/);
		expect(card.sent()).toEqual([
			["market.delegate", { staff: "kit", post: { role: "psychologist" } }],
		]);
		expect(card.text()).toContain("Lo lleva Bo");
	});

	test("says why they stopped, and goes on once they may", async () => {
		const card = await openCard("Cy", [
			appoint,
			instruct({ maxSalary: 1 }),
			["market.delegate", { staff: "cy" }],
		]);
		await waitFor(() =>
			expect(card.text()).toContain("Pide más que tu sueldo máximo"),
		);
		await card.press("Que siga el director");
		fireEvent.keyDown(screen.getByRole("slider", { name: SALARY }), {
			key: "End",
		});
		expect(shown(SALARY)).toBe("Sin límite");
		await card.press("Encargárselo");
		await screen.findByText(/^Cy firma.*\. Lo ha cerrado Bo$/);
		expect(card.sent()).toEqual([
			["market.delegate", { staff: "cy", instructions: {} }],
		]);
	});

	test("what the instructions forbid is said without leaving", async () => {
		const card = await openCard("Cy", [appoint]);
		await card.press("Renovar");
		await card.press("Que negocie el director");
		await card.user.click(screen.getByRole("radio", { name: "1" }));
		await card.press("Encargárselo");
		expect((await screen.findByRole("alert")).textContent).toBe(
			"No puede firmar por esos años.",
		);
		await card.press("Volver");
		expect(screen.queryByRole("alert")).toBeNull();
	});

	test("goes on from its own limits, which are not those of the others", async () => {
		const card = await openCard("Cy", [
			appoint,
			instruct({ maxSalary: 200_000 }),
			["market.delegate", { staff: "cy", instructions: { maxSalary: 1 } }],
		]);
		await card.press("Que siga el director");
		expect(shown(SALARY)).toBe("1 $");
		expect(card.text()).toContain("Solo para esta operación");
		expect(card.text()).not.toContain("en cada oferta");
		await card.press("Volver");
		await card.press("Cambiar la oferta");
		await card.press("Que siga el director");
		expect(shown(SALARY)).toBe("1 $");
	});

	test("sends the limits it shows, not the ones the talks kept", async () => {
		const card = await openCard("Cy", [
			appoint,
			["market.delegate", { staff: "cy", instructions: { maxSalary: 1 } }],
		]);
		await card.press("Que siga el director");
		await write(card, SALARY, "300000");
		await write(card, SALARY, "1");
		await card.press("Encargárselo");
		await screen.findByRole("alert");
		expect(card.sent()).toEqual([
			["market.delegate", { staff: "cy", instructions: { maxSalary: 1 } }],
		]);
	});

	test("starts from the general limits once the offer is withdrawn", async () => {
		const own = { maxSalary: 15_100, years: 3 };
		const card = await openCard("Kit", [
			appoint,
			free,
			["market.delegate", { ...toKit[1], instructions: own }],
		]);
		await card.press("Retirar la oferta");
		await screen.findByText(/Has retirado tu oferta/);
		await screen.findByRole("button", { name: "Ofrecer" });
		expect(card.text()).not.toContain("Lo lleva Bo");
		await card.press("Ofrecer");
		await card.press("Que siga el director");
		expect(shown(SALARY)).toBe("Sin límite");
		expect(screen.getByRole("radio", { name: "Sin fijar" })).toHaveProperty(
			"checked",
			true,
		);
		await card.press("Encargárselo");
		await screen.findByText(/Kit se lo piensa/);
		const [, [, last] = []] = card.sent();
		expect(last).not.toHaveProperty("instructions");
	});

	test.each<[string, string, readonly Sent[], string]>([
		["without a director", "Cy", [], "Sin director deportivo"],
		[
			"with them away",
			"Cy",
			[
				appoint,
				[
					"search.start",
					{
						person: "bo",
						need: {
							role: "top",
							minLevel: 70,
							maxAge: 25,
							transfers: 20_000_000,
							wages: 20_000_000,
							profile: "winNow",
						},
					},
				],
			],
			"Está en una búsqueda",
		],
		["for their own contract", "Bo", [appoint], "Es su contrato"],
	])("%s it cannot be, and says why", async (_, name, sent, why) => {
		const card = await openCard(name, sent);
		await card.press("Renovar");
		await screen.findByRole("button", { name: "Que negocie el director" });
		await waitFor(() =>
			expect(card.noteOf("Que negocie el director")).toBe(why),
		);
		expect(card.isOff("Que negocie el director")).toBe(true);
	});

	test("in English too", async () => {
		const card = await openCard("Cy", [appoint], "en-US");
		await card.press("Renew");
		await card.press("Let the director negotiate");
		expect(card.text()).toContain("Gives 3.2% over what they ask");
		await card.press("Hand it over");
		await screen.findByText(/Closed by Bo/);
	});
});

describe("the instructions in Staff", () => {
	test("take back what no longer fits, and say so", async () => {
		const game = await openGame([appoint, free, toKit]);
		await game.goTo("Staff");
		await game.press("Instrucciones del director");
		const dialog = await screen.findByRole("dialog", {
			name: "Instrucciones de Bo",
		});
		expect(shown("Traspaso máximo")).toBe("Sin límite");
		expect(plain(dialog.textContent)).toContain(
			"Límites para lo que le encargues; en cada oferta puedes poner otros",
		);
		await write(game, SALARY, "1000");
		await game.user.click(
			within(dialog).getByRole("button", { name: "Guardar" }),
		);
		await screen.findByText("Ha retirado 1 oferta que ya no entraba");
		expect(game.sent()).toEqual([["market.instruct", { maxSalary: 1000 }]]);
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		await game.goTo("Mercado");
		await game.user.click(
			await screen.findByRole("radio", { name: /Negociaciones/ }),
		);
		const over = await screen.findByRole("region", {
			name: "Cerradas en esta ventana",
		});
		expect(plain(over.textContent)).toContain("Bo la retiró: sueldo máximo");
	});

	test("without anyone in the post there are none to give", async () => {
		const game = await openGame([]);
		await game.goTo("Staff");
		await screen.findByRole("combobox", { name: "Director deportivo" });
		expect(
			screen.queryByRole("button", { name: "Instrucciones del director" }),
		).toBeNull();
	});
});

test("Negociaciones tells who negotiated and what they kept (D4)", async () => {
	const game = await openGame([
		appoint,
		instruct({ maxSalary: 300_000 }),
		["market.delegate", { staff: "cy" }],
		free,
		toKit,
	]);
	await game.goTo("Mercado");
	await game.user.click(
		await screen.findByRole("radio", { name: /Negociaciones/ }),
	);
	const waiting = await screen.findByRole("region", {
		name: "Esperan respuesta",
	});
	expect(plain(waiting.textContent)).toContain("Ofrece Bo");
	const over = screen.getByRole("region", { name: "Cerradas en esta ventana" });
	expect(plain(over.textContent)).toMatch(/Bo ahorró \d{3}\.\d{3} \$ al año/);
});

test.each<[string, readonly Sent[], string]>([
	[
		"the user's limit",
		[instruct({ maxSalary: 1 }), toCy],
		"Bo espera otro límite",
	],
	[
		"nothing any more",
		[instruct({ maxSalary: 1 }), toCy, instruct({})],
		"Bo puede seguir",
	],
])("Negociaciones tells that %s stops them", async (_, sent, told) => {
	const game = await openGame([appoint, ...sent]);
	await game.goTo("Mercado");
	await game.user.click(
		await screen.findByRole("radio", { name: /Negociaciones/ }),
	);
	const due = await screen.findByRole("region", { name: "Te toca responder" });
	expect(plain(due.textContent)).toContain(told);
});

test("sent on a search they go by their own post, and the user negotiates", async () => {
	const { user, goTo, press } = await openGame([appoint]);
	await goTo("Mercado");
	await press("Encargar búsqueda");
	const dialog = await screen.findByRole("alertdialog");
	const said = () => plain(dialog.textContent);
	// With the only analyst away, the values are the director's.
	expect(said()).toContain("Bo estima los valores del Mercado");
	const bo = within(dialog).getByRole("radio", { name: /^bo/i });
	expect(plain(bo.closest("label")?.textContent)).toContain(
		"Director deportivo",
	);
	await user.click(bo);
	expect(said()).toContain("negocias tú");
});
