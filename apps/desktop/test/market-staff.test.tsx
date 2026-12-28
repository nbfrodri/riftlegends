import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { currency } from "../src/renderer/settings/currency";
import { openMarket, plain, rowOf, type Setup } from "./open-market";

// The staff in a career's Market (plan 29, hiring, U1; #1943), with the real
// core and a fictional career of four clubs. Forge, the user's, has Ana as
// head coach and Cy as its only analyst.

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	currency.set("usd");
	setViewportHeight(720);
});

const signed = (untilSeason: number, buyout: number | null = 200_000) => ({
	contract: { salary: 90_000, untilSeason, buyout, estimated: [] },
});
const crew: Setup = {
	staff: [
		{ id: "Boro", team: "shoal", role: "headCoach" },
		{ id: "Lume", team: "breakwater", role: "assistantCoach" },
	],
	staffLevels: {
		ana: { headCoach: 71, psychologist: 50 },
		cy: { headCoach: 40, psychologist: 45 },
		Boro: { headCoach: 78, psychologist: 52 },
		Lume: { headCoach: 65, psychologist: 80 },
	},
};
const window = (status: "open" | "closed", transfers = 1_000_000) =>
	({
		overview: (view) => ({
			...view,
			window:
				status === "open" ? { status, closes: 200 } : { status, opens: 200 },
			limits: { ...view.limits, transfers },
		}),
	}) satisfies Setup;

async function openStaff(setup: Setup = {}) {
	const opened = await openMarket({ ...crew, ...setup });
	await opened.user.click(screen.getByRole("radio", { name: "Staff" }));
	await screen.findByText("Boro", { selector: "td *" });
	return opened;
}
const people = () =>
	[...screen.getByRole("table").querySelectorAll("tr[data-row-id]")].map(
		(row) => row.querySelector("[data-cell-text]")?.textContent,
	);
const cell = (name: string, column: string) => {
	const at = screen
		.getAllByRole("columnheader")
		.findIndex(({ textContent }) => textContent === column);
	const found = rowOf(name).cells[at];
	if (!found) throw new Error(`no ${column}`);
	return found;
};
const posts = () => within(screen.getByRole("radiogroup", { name: "Puesto" }));
const post = (name: string) => posts().getByRole("radio", { name });
/** Who has the post in the user's club, as it is read. */
const held = (name: string) =>
	document.getElementById(post(name).getAttribute("aria-describedby") ?? "")
		?.textContent;
const filters = () =>
	within(screen.getByRole("complementary", { name: "Filtros" }));

describe("the level in a post (U1)", () => {
	test("choosing another post changes the level and the order", async () => {
		const { user } = await openStaff();
		expect((post("Head coach") as HTMLInputElement).checked).toBe(true);
		expect(people()).toEqual(["Boro", "Ana", "Lume", "Cy"]);
		expect(cell("Lume", "Nivel").textContent).toMatch(/^65/);

		await user.click(post("Psicólogo"));
		expect(people()).toEqual(["Lume", "Boro", "Ana", "Cy"]);
		expect(cell("Lume", "Nivel").textContent).toMatch(/^80/);
	});

	test("at the same level, the cheapest goes first", async () => {
		const worth = (dollars: number) => ({
			value: { min: dollars, max: dollars },
		});
		await openStaff({
			staffLevels: { ...crew.staffLevels, Lume: { headCoach: 78 } },
			staffTerms: { Boro: worth(900_000), Lume: worth(300_000) },
		});
		expect(people().slice(0, 2)).toEqual(["Lume", "Boro"]);
	});

	test("compares it with whoever has the post in the user's club", async () => {
		const { user } = await openStaff();
		expect(cell("Boro", "Nivel").textContent).toContain("+7 frente a Ana");
		expect(cell("Lume", "Nivel").textContent).toContain("−6 frente a Ana");
		expect(cell("Ana", "Nivel").textContent).not.toContain("frente a");
		// Nobody would lose an empty post.
		await user.click(post("Psicólogo"));
		expect(cell("Lume", "Nivel").textContent).not.toContain("frente a");
	});

	test("with every analyst's post taken, the weakest would leave", async () => {
		const analyst = (id: string) =>
			({ id, team: "forge", role: "analyst" }) as const;
		const { user } = await openStaff({
			staff: [...(crew.staff ?? []), analyst("Mo"), analyst("Ny")],
			staffLevels: {
				...crew.staffLevels,
				Mo: { analyst: 55 },
				Boro: { analyst: 70 },
			},
		});
		await user.click(post("Analista"));
		expect(cell("Boro", "Nivel").textContent).toContain("+15 frente a Mo");
	});

	test("each post says who has it in the user's club, or that it is empty", async () => {
		await openStaff();
		expect(held("Head coach")).toBe("Ana 71");
		expect(held("Psicólogo")).toBe("Vacío");
		expect(held("Analista")).toBe("Cy 60, Vacío, Vacío");
	});
});

describe("what it takes to hire them", () => {
	test("the clause is paid only with the market open", async () => {
		const terms = { Boro: signed(2028) };
		await openStaff({ ...window("closed"), staffTerms: terms });
		expect(plain(cell("Boro", "Cláusula").textContent)).toBe(
			"0,20 M$ Mercado cerrado",
		);
		cleanup();
		await openStaff({ ...window("open"), staffTerms: terms });
		expect(plain(cell("Boro", "Cláusula").textContent)).toBe("0,20 M$");
	});

	test("one the club cannot pay says how much it lacks", async () => {
		await openStaff({
			...window("open", 150_000),
			staffTerms: { Boro: signed(2028), ana: signed(2028) },
		});
		expect(plain(cell("Boro", "Cláusula").textContent)).toBe(
			"0,20 M$ Te faltan 50.000 $",
		);
		// Nobody pays for their own people.
		expect(plain(cell("Ana", "Cláusula").textContent)).toBe("0,20 M$");
	});

	test("whoever has no club is free, and the shortcut leaves only them", async () => {
		const { user } = await openStaff({
			free: ["Lume"],
			staffTerms: { Lume: { status: "free", contract: null } },
		});
		expect(cell("Lume", "Equipo").textContent).toBe("Libre");
		expect(cell("Lume", "Cláusula").textContent).toBe("");
		await user.click(filters().getByRole("button", { name: "Libres" }));
		expect(people()).toEqual(["Lume"]);
	});

	test("a contract that ends in the season being played stands out", async () => {
		await openStaff({
			staffTerms: { Boro: signed(2026), Lume: signed(2027) },
		});
		expect(cell("Boro", "Contrato").textContent).toBe("2026, acaba este año");
		expect(cell("Lume", "Contrato").textContent).toBe("2027");
	});
});

describe("the list", () => {
	test("with nobody left it says so, and clearing brings all back", async () => {
		const { user } = await openStaff();
		await user.click(filters().getByRole("button", { name: "Libres" }));
		expect(
			screen.getByText("Nadie del staff coincide con el filtro."),
		).toBeTruthy();
		await user.click(
			filters().getByRole("button", { name: "Limpiar filtros" }),
		);
		expect(people()).toHaveLength(4);
	});

	test("has no filter that only makes sense for players", async () => {
		await openStaff();
		expect(filters().queryByRole("group", { name: "Posición" })).toBeNull();
		expect(filters().queryByRole("button", { name: "En venta" })).toBeNull();
	});

	test("a row opens the card; post, filter and row are kept", async () => {
		const { user } = await openStaff();
		await user.click(post("Psicólogo"));
		await user.type(screen.getByRole("searchbox"), "bor");
		await waitFor(() => expect(people()).toEqual(["Boro"]));
		rowOf("Boro").focus();
		await user.keyboard("{Enter}");
		const card = screen.getByRole("dialog", { name: "Ficha de staff: Boro" });
		// The card's own level is that of the role they are known for.
		expect(card.textContent?.match(/Nivel (\d+)/)?.[1]).toBe("78");
		await user.keyboard("{Escape}");
		expect(document.activeElement).toBe(rowOf("Boro"));
		await user.click(screen.getByRole("radio", { name: "Jugadores" }));
		await user.click(screen.getByRole("radio", { name: "Staff" }));
		expect((post("Psicólogo") as HTMLInputElement).checked).toBe(true);
		expect(people()).toEqual(["Boro"]);
	});

	test("says why when the core does not answer", async () => {
		const { user } = await openMarket({ ...crew, failing: "market.staff" });
		await user.click(screen.getByRole("radio", { name: "Staff" }));
		expect(await screen.findByRole("alert")).toBeTruthy();
		expect(screen.queryByRole("table")).toBeNull();
	});
});
