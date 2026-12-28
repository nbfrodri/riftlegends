import {
	STAFF_ATTRIBUTES,
	type StaffMember,
	staffMember,
} from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";

// Plan 29, U6 (#1441): the career's Staff screen. One selector per post with
// the club's staff by their level in it; each choice is saved at once with
// `staff.assign` by the real core.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => localStorage.clear());

const careers = careersCore();

const member = (
	name: string,
	knownRole: StaffMember["knownRole"],
	level: number,
	others: Partial<StaffMember["attributes"]> = {},
	team = "forge",
) =>
	staffMember.parse({
		id: name.toLowerCase(),
		team,
		name,
		knownRole,
		attributes: {
			...Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, level])),
			...others,
		},
		nationality: "ES",
		languages: ["es"],
	});

/** Dee has no post: the club already has an assistant. */
const STAFF = [
	member("Ana", { role: "headCoach" }, 50),
	member("Bo", { role: "assistantCoach" }, 80),
	// The best psychologist of the club.
	member("Cy", { role: "analyst" }, 60, {
		motivation: 90,
		egoManagement: 90,
		composure: 90,
	}),
	member("Dee", { role: "assistantCoach" }, 70),
	member("Rival", { role: "headCoach" }, 99, {}, "shoal"),
];

const words = {
	"es-ES": {
		coach: (role: string) => `Coach de posición (${role})`,
		analyst: "Analista",
		psychologist: "Psicólogo",
		empty: "Vacío",
		unassigned: "Sin puesto",
		promoted:
			"Bo pasa a Head coach. El puesto de Assistant coach queda vacío. Ana se queda sin puesto.",
		emptied: "El puesto de Head coach queda vacío. Ana se queda sin puesto.",
	},
	"en-US": {
		coach: (role: string) => `Position coach (${role})`,
		analyst: "Analyst",
		psychologist: "Psychologist",
		empty: "Empty",
		unassigned: "Unassigned",
		promoted:
			"Bo moves to Head coach. The Assistant coach post is now empty. Ana is left without a post.",
		emptied: "The Head coach post is now empty. Ana is left without a post.",
	},
};

async function openStaff(staff = STAFF, locale: keyof typeof words = "es-ES") {
	careers.create({ name: "Forge", staff });
	const career = await openCareer(careers, locale);
	await career.user.click(
		career.sidebar.getByRole("button", { name: "Staff" }),
	);
	await screen.findByRole("heading", { level: 1, name: "Staff" });
	return career;
}

const post = (name: string) => screen.getByRole("combobox", { name });
/** The arrow of the selector is only drawn. */
const holder = (name: string) => post(name).textContent?.replace("▼", "");
const optionNames = async () =>
	(await screen.findAllByRole("option")).map(
		(option) => option.textContent?.match(/^\S+/)?.[0],
	);
const lastSent = (core: Awaited<ReturnType<typeof openStaff>>["core"]) =>
	core.send.mock.lastCall?.[0];

describe.each(["es-ES", "en-US"] as const)("in %s", (locale) => {
	const text = words[locale];

	it("has a selector for every post, with its holder", async () => {
		await openStaff(STAFF, locale);
		await screen.findByRole("combobox", { name: "Head coach" });
		expect(holder("Head coach")).toContain("Ana");
		expect(holder("Assistant coach")).toContain("Bo");
		expect(holder(`${text.analyst} 1`)).toContain("Cy");
		// Analysts close any gap: only the next free place can be filled.
		expect(holder(`${text.analyst} 2`)).toBe(text.empty);
		expect(screen.queryByRole("combobox", { name: `${text.analyst} 3` })).toBe(
			null,
		);
		for (const role of ["Top", "Mid", "ADC", "Support"])
			expect(holder(text.coach(role))).toBe(text.empty);
		expect(holder(text.psychologist)).toBe(text.empty);
		const free = within(screen.getByRole("list", { name: text.unassigned }));
		expect(free.getAllByRole("listitem")).toHaveLength(1);
		expect(free.getByText("Dee")).toBeTruthy();
	});

	it("saves a promotion at once and says what it leaves empty", async () => {
		const { user, core } = await openStaff(STAFF, locale);
		await user.click(
			await screen.findByRole("combobox", { name: "Head coach" }),
		);
		await user.click(await screen.findByRole("option", { name: /^Bo/ }));
		await waitFor(() => expect(holder("Head coach")).toContain("Bo"));
		expect(lastSent(core)).toMatchObject({
			kind: "staff.assign",
			payload: { team: "forge", post: { role: "headCoach" }, person: "bo" },
		});
		expect(holder("Assistant coach")).toBe(text.empty);
		expect(screen.getByRole("status").textContent).toBe(text.promoted);
		expect(
			within(screen.getByRole("list", { name: text.unassigned })).getByText(
				"Ana",
			),
		).toBeTruthy();
	});

	it("leaves a post empty", async () => {
		const { user } = await openStaff(STAFF, locale);
		await user.click(
			await screen.findByRole("combobox", { name: "Head coach" }),
		);
		await user.click(await screen.findByRole("option", { name: text.empty }));
		await waitFor(() => expect(holder("Head coach")).toBe(text.empty));
		expect(screen.getByRole("status").textContent).toBe(text.emptied);
	});
});

it("orders each selector by the level in its post, with the current one", async () => {
	const { user } = await openStaff();
	await user.click(await screen.findByRole("combobox", { name: "Head coach" }));
	expect(await optionNames()).toEqual(["Bo", "Dee", "Cy", "Ana", "Vacío"]);
	expect(
		screen.getByRole("option", { name: /^Bo.*Ahora: Assistant coach.*80/ }),
	).toBeTruthy();
	expect(
		screen.getByRole("option", {
			name: /^Dee.*Sin puesto\. Rol conocido: Assistant coach.*70/,
		}),
	).toBeTruthy();
	await user.keyboard("{Escape}");
	await user.click(post("Psicólogo"));
	expect(await optionNames()).toEqual(["Cy", "Bo", "Dee", "Ana", "Vacío"]);
});

it("works with the keyboard and keeps the focus on the selector", async () => {
	const { user } = await openStaff();
	await screen.findByRole("combobox", { name: "Psicólogo" });
	post("Psicólogo").focus();
	await user.keyboard("{Enter}");
	await screen.findByRole("option", { name: /^Cy/ });
	await user.keyboard("{Home}{Enter}");
	await waitFor(() => expect(holder("Psicólogo")).toContain("Cy"));
	await waitFor(() => expect(document.activeElement).toBe(post("Psicólogo")));
	// Its analyst place is the next free one again.
	expect(holder("Analista 1")).toBe("Vacío");
	expect(screen.queryByRole("combobox", { name: "Analista 2" })).toBeNull();
});

it("does not offer an analyst another analyst's place: they are the same", async () => {
	const { user } = await openStaff();
	await user.click(await screen.findByRole("combobox", { name: "Analista 2" }));
	expect(await optionNames()).toEqual(["Bo", "Dee", "Ana", "Vacío"]);
	await user.click(screen.getByRole("option", { name: /^Dee/ }));
	await waitFor(() => expect(holder("Analista 2")).toContain("Dee"));
	expect(holder("Analista 3")).toBe("Vacío");
	expect(screen.getByText("Todo tu staff tiene puesto.")).toBeTruthy();
});

const ANALYSTS = [
	...STAFF,
	member("Eve", { role: "analyst" }, 65),
	member("Fay", { role: "analyst" }, 55),
];

it("says the analysts' post is empty only when none is left", async () => {
	const { user } = await openStaff(ANALYSTS);
	const choose = async (selector: string, name: RegExp) => {
		await user.click(await screen.findByRole("combobox", { name: selector }));
		await user.click(await screen.findByRole("option", { name }));
	};
	const says = (text: string) =>
		waitFor(() => expect(screen.getByRole("status").textContent).toBe(text));
	await choose("Psicólogo", /^Cy/);
	await says("Cy pasa a Psicólogo.");
	await waitFor(() => expect(holder("Analista 3")).toBe("Vacío"));
	const [first, second] = [holder("Analista 1"), holder("Analista 2")];
	await choose("Analista 1", /^Vacío/);
	await says(`${first} se queda sin puesto.`);
	await waitFor(() => expect(holder("Analista 1")).toBe(second));
	await choose("Analista 1", /^Vacío/);
	await says(
		`El puesto de Analista queda vacío. ${second} se queda sin puesto.`,
	);
});

it("takes no other change until it shows the last one", async () => {
	const { user, core } = await openStaff(ANALYSTS);
	await screen.findByRole("combobox", { name: "Analista 3" });
	const [first, second, third] = [1, 2, 3].map((n) => holder(`Analista ${n}`));
	const query = core.query.getMockImplementation();
	if (!query) throw new Error("The core does not answer");
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	core.query.mockImplementation(async (request) => {
		if (request.kind === "content.database") await held;
		return query(request);
	});
	await user.click(post("Analista 1"));
	await user.click(await screen.findByRole("option", { name: "Vacío" }));
	// Saved, but the screen still shows who was there.
	await screen.findByText(`${first} se queda sin puesto.`);
	expect(holder("Analista 1")).toBe(first);
	await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
	const sent = core.send.mock.calls.length;
	// The next list opens, but a choice waits; nothing is disabled, so the
	// keyboard keeps its place.
	await user.click(post("Analista 2"));
	expect(post("Analista 2").getAttribute("aria-readonly")).toBe("true");
	expect(post("Analista 2").hasAttribute("disabled")).toBe(false);
	await user.click(await screen.findByRole("option", { name: "Vacío" }));
	expect(core.send.mock.calls).toHaveLength(sent);

	release();
	await waitFor(() => expect(holder("Analista 1")).toBe(second));
	expect(holder("Analista 2")).toBe(third);
	await user.click(await screen.findByRole("option", { name: "Vacío" }));
	await screen.findByText(`${third} se queda sin puesto.`);
	await waitFor(() => expect(holder("Analista 2")).toBe("Vacío"));
	expect(holder("Analista 1")).toBe(second);
});

it("has its live region from the start, for the first change to be read", async () => {
	await openStaff();
	await screen.findByRole("combobox", { name: "Head coach" });
	const status = screen.getByRole("status");
	expect(status.textContent).toBe("");
	expect(status.className).not.toMatch(/hidden/);
});

it("keeps who was there and says why when the core refuses", async () => {
	const { user, core } = await openStaff();
	await user.click(await screen.findByRole("combobox", { name: "Head coach" }));
	core.send.mockResolvedValueOnce({
		ok: false,
		error: { code: "stale-position", params: { expected: 1, received: 0 } },
	} as never);
	await user.click(await screen.findByRole("option", { name: /^Bo/ }));
	expect((await screen.findByRole("alert")).textContent).toContain(
		"El estado cambió",
	);
	expect(holder("Head coach")).toContain("Ana");
});

it("opens the card of a person and returns the focus", async () => {
	const { user } = await openStaff();
	for (const name of ["Ana", "Dee"]) {
		const card = await screen.findByRole("button", {
			name: new RegExp(`Ficha de staff: ${name}`),
		});
		await user.click(card);
		await screen.findByRole("dialog", { name: `Ficha de staff: ${name}` });
		await user.keyboard("{Escape}");
		await waitFor(() => expect(document.activeElement).toBe(card));
	}
});

it("cannot change anything without a club", async () => {
	const id = careers.create({ name: "Forge", staff: STAFF })[0] as string;
	careers.edit(id, (state) => {
		state.sacked = { season: 2026, reason: "grave" };
	});
	const { user, sidebar } = await openCareer(careers);
	await user.click(sidebar.getByRole("button", { name: "Staff" }));
	expect(await screen.findByText("No tienes equipo")).toBeTruthy();
	expect(screen.queryByRole("combobox")).toBeNull();
});

it("waits for the career to stop before taking changes", async () => {
	const { user, core, sidebar, next } = await openStaff();
	await next();
	await user.click(
		within(await screen.findByRole("dialog")).getByRole("button", {
			name: "Cerrar",
		}),
	);
	await user.click(sidebar.getByRole("button", { name: "Staff" }));
	const selector = await screen.findByRole("combobox", { name: "Head coach" });
	expect(selector.hasAttribute("disabled")).toBe(false);
	// A day that does not end: the career goes on.
	core.send.mockReturnValueOnce(new Promise(() => {}));
	await next();
	await screen.findByText(
		"Podrás cambiar los puestos cuando pares la carrera.",
	);
	expect(post("Head coach").hasAttribute("disabled")).toBe(true);
});

it("says so when the club has no staff", async () => {
	await openStaff(STAFF.filter(({ team }) => team === "shoal"));
	expect(await screen.findByText("Este equipo no tiene staff")).toBeTruthy();
	expect(screen.queryByRole("combobox")).toBeNull();
});

// Decision of the user (22-12): only effects that already work are shown.
it("claims no improvement the game does not have yet", async () => {
	await openStaff();
	await screen.findByRole("combobox", { name: "Head coach" });
	expect(screen.queryByText(/mejora|aporta|sube|bonus/i)).toBeNull();
});

describe("contracts and candidates (plan 29, hiring, U5; #1944)", () => {
	it("tells when the contract of each one ends", async () => {
		await openStaff();
		await waitFor(() =>
			expect(
				screen.getAllByText(/^(Hasta 20\d\d|Acaba este año)/, {
					selector: ".sr-only",
				}),
			).toHaveLength(4),
		);
	});

	it("an empty post leads to the candidates for it in the Market", async () => {
		const { user } = await openStaff();
		// One for each post without anybody, and none for those taken.
		expect(
			screen.queryByRole("button", { name: "Ver candidatos a Head coach" }),
		).toBeNull();
		await user.click(
			screen.getByRole("button", { name: "Ver candidatos a Psicólogo" }),
		);
		const chosen = (await screen.findByRole("radio", {
			name: "Psicólogo",
		})) as HTMLInputElement;
		expect(chosen.checked).toBe(true);
	});

	it("says it in English too", async () => {
		await openStaff(STAFF, "en-US");
		expect(
			screen.getByRole("button", { name: "See candidates for Psychologist" }),
		).toBeTruthy();
	});
});
