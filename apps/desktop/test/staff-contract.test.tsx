import {
	STAFF_ATTRIBUTES,
	type StaffMember,
	staffMember,
} from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { whyNotSigned } from "../src/renderer/database/card/contract/action-state";
import { currency } from "../src/renderer/settings/currency";
import { careersCore, type SavedState } from "./careers-core";
import { openCareer } from "./open-career";
import { plain, rowOf } from "./open-market";

// The contract in the card of someone of the staff (plan 29, hiring, U2 to U4
// and U6; #1944), with the real core. Forge, the user's, has Ana as head coach
// and Cy as its only analyst; the market is open.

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
	level: number,
	team = "forge",
) =>
	staffMember.parse({
		id: name.toLowerCase(),
		team,
		name,
		knownRole,
		attributes: Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, level])),
		nationality: "ES",
		languages: ["es"],
	});
const STAFF = [
	member("Ana", { role: "headCoach" }, 50),
	member("Cy", { role: "analyst" }, 60),
	member("Boro", { role: "headCoach" }, 70, "shoal"),
	member("Lume", { role: "assistantCoach" }, 55, "breakwater"),
];

/** Next to nothing: they ask for more. */
const LOW = 1;

interface Setup {
	locale?: string;
	staff?: StaffMember[];
	/** Sacked by the user before the career is opened. */
	sacked?: string;
	/** Sent next, before it is opened too. */
	sent?: (readonly [kind: string, payload: object])[];
	/** The international that locks the user's roster. */
	lockedBy?: string;
	edit?: (state: SavedState) => void;
}

/** The careers, with the roster of the user's club locked by an international. */
const lockedIn = (lockedBy: string | undefined): typeof careers => ({
	...careers,
	apis: () => {
		const apis = careers.apis();
		if (!lockedBy) return apis;
		const { query } = apis.core;
		const locked = async (asked: Parameters<typeof query>[0]) => {
			const answer: { ok: boolean; view?: object } = await query(asked);
			return asked.kind === "market.overview" && answer.ok
				? { ...answer, view: { ...answer.view, lockedBy } }
				: answer;
		};
		return {
			...apis,
			core: { ...apis.core, query: vi.fn(locked) as unknown as typeof query },
		};
	},
});

async function openCard(name: string, setup: Setup = {}) {
	const { locale = "es-ES", staff = STAFF, sacked, sent = [], edit } = setup;
	const [id = ""] = careers.create({ name: "Forge", staff });
	if (sacked) careers.send(id, "staff.release", { staff: sacked });
	for (const command of sent) careers.send(id, ...command);
	if (edit) careers.edit(id, edit);
	const opened = await openCareer(lockedIn(setup.lockedBy), locale);
	const { user, sidebar } = opened;
	const es = locale === "es-ES";
	await user.click(
		sidebar.getByRole("button", { name: es ? "Mercado" : "Market" }),
	);
	await screen.findByRole("table");
	await user.click(screen.getByRole("radio", { name: "Staff" }));
	await screen.findByText(name, { selector: "td *" });
	await user.click(rowOf(name));
	const dialog = await screen.findByRole("dialog");
	await user.click(within(dialog).getByText(es ? "Contrato" : "Contract"));
	await within(dialog).findByRole("region", { name: new RegExp(`^${name}`) });
	const view = within(dialog);
	const button = (label: string | RegExp) =>
		view.getByRole("button", { name: label });
	return {
		...opened,
		view,
		text: () => plain(dialog.textContent),
		buttons: () =>
			[...dialog.querySelectorAll("section button")].map(
				({ textContent }) => textContent,
			),
		press: async (label: string | RegExp) =>
			user.click(await view.findByRole("button", { name: label })),
		isOff: (label: string | RegExp) =>
			button(label).getAttribute("aria-disabled") === "true",
		noteOf: (label: string | RegExp) => {
			const note = button(label).getAttribute("aria-describedby");
			return plain(note && document.getElementById(note)?.textContent);
		},
		salary: () =>
			view.getByRole("textbox", {
				name: /al año|per year/,
			}) as HTMLInputElement,
	};
}
type Card = Awaited<ReturnType<typeof openCard>>;

async function openForm(name: string, button: string, setup?: Setup) {
	const card = await openCard(name, setup);
	await card.press(button);
	await card.view.findByRole("group", { name: /Años|Years/ });
	await waitFor(() =>
		expect(
			card.view.getAllByRole("button").at(-1)?.getAttribute("aria-disabled"),
		).not.toBe("true"),
	);
	return card;
}
async function pay({ user, salary }: Card, figure: string) {
	await user.clear(salary());
	await user.type(salary(), figure);
	await user.tab();
}
const post = ({ view }: Card) => view.getByRole("combobox", { name: "Puesto" });
async function choosePost(card: Card, name: RegExp) {
	await card.user.click(post(card));
	await card.user.click(await screen.findByRole("option", { name }));
}
/** The salary and the posts of the last contract signed or offered. */
const sentTo = ({ core }: Card, kind: string) =>
	core.send.mock.calls
		.map(([command]) => command as { kind: string; payload: unknown })
		.filter((command) => command.kind === kind)
		.map(({ payload }) => payload);

describe("what can be done with them (U2)", () => {
	test("someone of another club: only their clause", async () => {
		const card = await openCard("Boro");
		expect(card.buttons()).toEqual(["Pagar la cláusula"]);
		expect(card.isOff("Pagar la cláusula")).toBe(false);
		expect(card.text()).toMatch(/Cláusula ?\d,\d\d M\$/);
		// Neither a price to haggle over nor a slot of import.
		expect(card.text()).not.toMatch(/Su club pide|importado|Residen/);
	});

	test("the user's: renewing and sacking", async () => {
		const card = await openCard("Ana");
		expect(card.buttons()).toEqual(["Despedir", "Renovar"]);
		expect(card.noteOf("Despedir")).toMatch(/^Cuesta /);
		expect(card.noteOf("Renovar")).toMatch(/^Hasta 20\d\d como mucho$/);
	});

	test("someone free: an offer", async () => {
		const card = await openCard("Ana", { sacked: "ana" });
		expect(card.buttons()).toEqual(["Ofrecer"]);
		expect(card.text()).toContain("Sin traspaso");
	});

	test("what cannot be done stays, with why", async () => {
		const card = await openCard("Boro", {
			edit: ({ contracts }) => {
				for (const contract of contracts)
					if ("staff" in contract && contract.staff === "boro")
						contract.buyout = 90_000_000;
			},
		});
		expect(card.isOff("Pagar la cláusula")).toBe(true);
		expect(card.noteOf("Pagar la cláusula")).toMatch(/^Te faltan /);
	});

	test("the wheel speaks of the post, not of the minutes nor of a personality", async () => {
		const card = await openCard("Boro");
		const reasons = card.view
			.getByRole("list", { name: "Lo que le importa a Boro" })
			.querySelectorAll("li");
		const said = [...reasons].map(({ textContent }) => plain(textContent));
		expect(said).toHaveLength(6);
		expect(said[2]).toMatch(/^Puesto: igual/);
		expect(said.join()).not.toMatch(/Jug/);
		expect(card.text()).not.toContain("Personalidad");
	});
});

describe("the offer (U3)", () => {
	test("has a post instead of a transfer fee, and the clause is fixed", async () => {
		const card = await openForm("Boro", "Pagar la cláusula");
		expect(post(card).textContent).toContain("Head coach");
		expect(card.view.getAllByRole("slider")).toHaveLength(2);
		expect(card.view.queryByRole("textbox", { name: "Para su club" })).toBe(
			null,
		);
		expect(card.text()).toMatch(/Cláusula ?\d,\d\d M\$/);
	});

	test("says who loses the post, and changing it changes that", async () => {
		const card = await openForm("Boro", "Pagar la cláusula");
		await waitFor(() => expect(card.text()).toContain("Sustituye a Ana"));
		await choosePost(card, /^Psicólogo/);
		await waitFor(() => expect(card.text()).not.toContain("Sustituye a"));
		expect(card.text()).toContain("Puesto vacío");
	});

	test("a figure changes what is left for wages", async () => {
		const card = await openForm("Boro", "Pagar la cláusula");
		const left = () => /Sueldos ?(faltan )?([\d.,]+)/.exec(card.text())?.[2];
		const before = left();
		await pay(card, "900000");
		await waitFor(() => expect(left()).not.toBe(before));
	});

	test("well paid, they sign at once in that post", async () => {
		const card = await openForm("Boro", "Pagar la cláusula");
		await choosePost(card, /^Psicólogo/);
		await pay(card, "600000");
		await waitFor(() => expect(card.isOff("Pagar la cláusula")).toBe(false));
		await card.press("Pagar la cláusula");
		await card.view.findByText("Boro firma contigo");
		expect(sentTo(card, "staff.offer")).toEqual([
			{
				staff: "boro",
				post: { role: "psychologist" },
				salary: 600_000,
				years: expect.any(Number),
			},
		]);
		expect(sentTo(card, "market.offer")).toEqual([]);
		await waitFor(() =>
			expect(card.buttons()).toEqual(["Despedir", "Renovar"]),
		);
	});

	test("badly paid, they ask for more and giving it signs", async () => {
		const card = await openForm("Ana", "Renovar");
		expect(card.view.queryByRole("combobox", { name: "Puesto" })).toBe(null);
		// The lowest figure that is not an insult depends on the core: down from
		// what they earn until they ask for more.
		const now = Number(card.salary().value.replace(/\D/g, ""));
		await pay(card, String(Math.round(now * 0.8)));
		await waitFor(() => expect(card.isOff(/^Renovar por/)).toBe(false));
		await card.press(/^Renovar por/);
		await card.view.findByText(/^Ana pide /);
		await card.press(/^Darle /);
		await card.view.findByText("Ana firma contigo");
		const [first, second] = sentTo(card, "staff.offer") as object[];
		expect(first).not.toHaveProperty("post");
		expect(second).not.toHaveProperty("post");
	});

	test("what they ask for is theirs, not their club's", async () => {
		const card = await openCard("Ana", {
			sent: [["staff.offer", { staff: "ana", salary: LOW, years: 3 }]],
		});
		await card.view.findByRole("button", { name: /^Darle / });
		expect(card.text()).toMatch(/Pide al año ?[\d.]+ \$/);
		await card.press("Cambiar la oferta");
		await card.view.findByRole("group", { name: "Años" });
		expect(card.text()).toMatch(/Pide ?[\d.]+ \$ ?al año/);
		expect(card.text()).not.toContain("Su club pide");
		// Another figure can go back to theirs.
		const asked = card.salary().value;
		await pay(card, "900000");
		await card.press(/^Pide /);
		expect(card.salary().value).toBe(asked);
	});

	test("«Normal» is what is usual in the post chosen", async () => {
		// Assistant coach at their club: as head coach they would earn more.
		const card = await openForm("Kai", "Pagar la cláusula", {
			staff: [...STAFF, member("Kai", { role: "assistantCoach" }, 75, "shoal")],
		});
		const normal = () => /Normal ?([^A-Z]+)/.exec(card.text())?.[1];
		const asHead = normal();
		expect(asHead).toMatch(/\d/);
		await choosePost(card, /^Assistant coach/);
		await waitFor(() => expect(normal()).not.toBe(asHead));
		await choosePost(card, /^Head coach/);
		await waitFor(() => expect(normal()).toBe(asHead));
	});

	test("an offer waiting is in the post it was made for", async () => {
		const card = await openForm("Ana", "Ofrecer", { sacked: "ana" });
		await choosePost(card, /^Psicólogo/);
		await pay(card, "900000");
		await waitFor(() => expect(card.isOff("Ofrecer")).toBe(false));
		await card.press("Ofrecer");
		await card.view.findByText("Ana se lo piensa");
		await card.view.findByRole("button", { name: "Retirar la oferta" });
		expect(card.text()).toMatch(/Psicólogo ?50 Medio ?Puesto vacío/);
	});

	test("with the roster locked by an international, someone free still waits", async () => {
		const card = await openCard("Ana", {
			sacked: "ana",
			lockedBy: "first-stand",
		});
		expect(card.noteOf("Ofrecer")).toBe("Elige el próximo día de mercado");
		await card.press("Ofrecer");
		await card.view.findByRole("group", { name: "Años" });
		await waitFor(() =>
			expect(card.noteOf("Ofrecer")).toBe("Elige el próximo día de mercado"),
		);
	});

	test("the analysts gone, what an analyst asks for can still be given", async () => {
		const card = await openCard("Ana", {
			staff: [...STAFF, member("Dee", { role: "analyst" }, 40)],
			sacked: "ana",
			sent: [
				[
					"staff.offer",
					{
						staff: "ana",
						post: { role: "analyst", slot: 2 },
						salary: LOW,
						years: 3,
					},
				],
				["staff.release", { staff: "cy" }],
				["staff.release", { staff: "dee" }],
			],
		});
		await waitFor(() => expect(card.isOff(/^Darle /)).toBe(false));
		expect(card.noteOf(/^Darle /)).toBe("Elige el próximo día de mercado");
		await card.press("Cambiar la oferta");
		await waitFor(() => expect(post(card).textContent).toContain("Analista"));
		await waitFor(() => expect(card.isOff("Volver a ofrecer")).toBe(false));
		await card.press("Volver a ofrecer");
		await card.view.findByText("Ana se lo piensa");
		expect(sentTo(card, "staff.offer")).toEqual([
			expect.objectContaining({ post: { role: "analyst", slot: 0 } }),
		]);
	});

	test("someone free waits for the next day of the market, and it can be withdrawn", async () => {
		const card = await openForm("Ana", "Ofrecer", { sacked: "ana" });
		await pay(card, "900000");
		await waitFor(() =>
			expect(card.noteOf("Ofrecer")).toBe("Elige el próximo día de mercado"),
		);
		await card.press("Ofrecer");
		await card.view.findByText("Ana se lo piensa");
		await card.press("Retirar la oferta");
		await card.view.findByText("Has retirado tu oferta");
	});
});

test("only who plays for a club is refused for playing", () => {
	const words = {
		t: (key: string) => key,
		window: { open: true },
		who: { context: "staff" },
	} as unknown as Parameters<typeof whyNotSigned>[1];
	const why = (path: string) =>
		whyNotSigned({ code: "invalid-command", params: { path } }, words);
	expect(why("staff")).toBe("contract.state.staff");
	expect(why("player")).toBe("contract.state.staff");
	expect(why("post")).toBe("contract.state.notNow");
});

describe("where the card comes from", () => {
	test("looked at for a post, they are offered that one", async () => {
		const card = await openCard("Boro");
		await card.press("Cerrar ficha de staff");
		await card.user.click(screen.getByRole("radio", { name: "Psicólogo" }));
		await card.user.click(rowOf("Boro"));
		const view = within(await screen.findByRole("dialog"));
		await card.user.click(view.getByText("Contrato"));
		await card.user.click(
			await view.findByRole("button", { name: "Pagar la cláusula" }),
		);
		expect(
			(await view.findByRole("combobox", { name: "Puesto" })).textContent,
		).toContain("Psicólogo");
	});

	test("an offer under way opens on their contract", async () => {
		const card = await openForm("Ana", "Ofrecer", { sacked: "ana" });
		await pay(card, "900000");
		await waitFor(() => expect(card.isOff("Ofrecer")).toBe(false));
		await card.press("Ofrecer");
		await card.view.findByText("Ana se lo piensa");
		await card.press("Cerrar ficha de staff");
		await card.user.click(screen.getByRole("radio", { name: /Negociaciones/ }));
		await card.user.click(await screen.findByRole("button", { name: /Ana/ }));
		await within(await screen.findByRole("dialog")).findByRole("button", {
			name: "Retirar la oferta",
		});
	});
});

describe("sacking (U4)", () => {
	test("asks first, with what it costs and the post it leaves empty", async () => {
		const card = await openCard("Ana");
		await card.press("Despedir");
		expect(card.noteOf(/^Despedir por /)).toMatch(
			/^Queda libre hoy\. Liberas .* para sueldos\. El puesto de Head coach queda vacío\.$/,
		);
		expect(sentTo(card, "staff.release")).toEqual([]);
		await card.press("Volver");
		expect(document.activeElement?.textContent).toBe("Despedir");

		await card.press("Despedir");
		await card.press(/^Despedir por /);
		await card.view.findByText("Ana se queda sin club");
		expect(sentTo(card, "staff.release")).toEqual([{ staff: "ana" }]);
		await waitFor(() => expect(card.buttons()).toEqual(["Ofrecer"]));
	});

	test("«Elegir sustituto» goes to the posts, without sacking", async () => {
		const card = await openCard("Ana");
		await card.press("Despedir");
		await card.press("Elegir sustituto");
		await screen.findByRole("heading", { level: 1, name: "Staff" });
		expect(screen.queryByRole("dialog")).toBe(null);
		expect(sentTo(card, "staff.release")).toEqual([]);
	});

	test("without a post there is none to leave empty nor to fill", async () => {
		const card = await openCard("Dee", {
			staff: [...STAFF, member("Dee", { role: "headCoach" }, 40)],
		});
		await card.press("Despedir");
		expect(card.noteOf(/^Despedir por /)).not.toContain("vacío");
		expect(card.buttons()).not.toContain("Elegir sustituto");
	});
});

describe("in English (U6)", () => {
	test("the same view and form", async () => {
		const card = await openForm("Boro", "Pay the buyout", { locale: "en-US" });
		expect(card.view.getByRole("combobox", { name: "Post" })).toBeTruthy();
		await waitFor(() => expect(card.text()).toContain("Replaces Ana"));
		expect(card.text()).not.toMatch(/contract\.|staff\./);
	});
});
