import { ageOn } from "@rift-legends/contracts/age";
import { loadRealContent } from "@rift-legends/core";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { createAppRouter } from "../src/renderer/router";
import { renderWithDraftCore } from "./draft-core";
import { fakeAssets, testCatalog } from "./fake-assets";

// The market lists the real players of the content (#719), without the
// fields the content does not bring (form, contract, salary).

// The real content takes a while to load on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

// A window-sized list, as in the app at 1366×768: each render of the
// virtualised table mounts about 30 rows instead of 170 (#1323).
beforeEach(() => setViewportHeight(720));

afterEach(() => {
	cleanup();
	window.history.replaceState(null, "", "/");
});

const real = loadRealContent();
const players = real.draft.players;
const total = players.length;
/** The game date the sidebar shows. */
const ageOf = (p: (typeof players)[number]) => ageOn(p.birthDate, "2027-06-18");

async function open(locale = "en-US") {
	const ids = real.draft.champions.map((c) => c.id);
	const assets = fakeAssets(
		{ state: "ready", version: "16.23" },
		testCatalog(ids),
	);
	await renderWithDraftCore(
		<RouterProvider router={createAppRouter("/sandbox/mercado")} />,
		locale,
		undefined,
		undefined,
		{ assets: assets.api, content: "real" },
	);
	await screen.findByRole("table", {}, { timeout: 20_000 });
	return userEvent.setup();
}

const section = (name = "Players") => screen.getByRole("region", { name });
const status = (name?: string) =>
	within(section(name)).getByRole("status").textContent;
const panel = (name = "Filters") =>
	within(screen.getByRole("complementary", { name }));
// Plain DOM reads: a role query per row of the whole list is slow (#1323).
const bodyRows = () =>
	Array.from(
		(
			screen.getAllByRole("rowgroup")[1] as HTMLElement
		).querySelectorAll<HTMLTableRowElement>("tr:not([aria-hidden])"),
	);
const cellText = (row: HTMLTableRowElement, index: number) =>
	row.cells[index]?.textContent ?? "";
const rowOf = (handle: string) =>
	within(screen.getByRole("table"))
		.getAllByText(handle, { selector: "td, td *" })[0]
		?.closest("tr") as HTMLTableRowElement;

describe("Market with the real players", () => {
	test("lists every player of the content, with no made-up data", async () => {
		await open();
		expect(
			screen.getByRole("heading", { level: 1, name: "Market" }),
		).toBeTruthy();
		expect(
			screen.getAllByRole("columnheader").map((header) => header.textContent),
		).toEqual([
			"Player",
			"Nationality",
			"Age",
			"Role",
			"Team",
			"League",
			"Rating",
		]);
		expect(status()).toBe(`${total} of ${total} players`);
		expect(rowOf("Faker")).toBeTruthy();
		// The placeholder players are gone.
		for (const name of ["Nadir", "Cobalto", "Orión"]) {
			expect(screen.queryByText(name)).toBeNull();
		}
	});

	test("labels the table in Spanish", async () => {
		await open("es-ES");
		expect(
			screen.getByRole("heading", { level: 1, name: "Mercado" }),
		).toBeTruthy();
		expect(
			screen.getAllByRole("columnheader").map((header) => header.textContent),
		).toEqual([
			"Jugador",
			"Nacionalidad",
			"Edad",
			"Posición",
			"Equipo",
			"Liga",
			"Nivel",
		]);
		expect(status("Jugadores")).toBe(`${total} de ${total} jugadores`);
	});

	test("offers no filter on form, contract or salary", async () => {
		await open();
		const presets = within(
			panel().getByRole("group", { name: "Quick filters" }),
		);
		expect(
			presets.getAllByRole("button").map((button) => button.textContent),
		).toEqual(["Young", "Top rated"]);
		expect(panel().queryByRole("radiogroup", { name: "Form" })).toBeNull();
		expect(panel().queryByRole("radiogroup", { name: "Contract" })).toBeNull();
		expect(panel().queryByRole("group", { name: "Salary" })).toBeNull();
	});

	test("filters by role and team in the panel", async () => {
		const user = await open();
		await user.click(panel().getByRole("button", { name: "Mid" }));
		const mids = players.filter((p) => p.role === "mid");
		expect(status()).toBe(`${mids.length} of ${total} players`);
		await user.click(panel().getByRole("combobox", { name: "Team" }));
		await user.click(await screen.findByRole("option", { name: "Gen.G" }));
		expect(bodyRows().map((row) => cellText(row, 0))).toEqual(
			mids.filter((p) => p.team === "Gen.G").map((p) => p.handle),
		);
	});

	test("plan 50, U3: includes secondary positions, with the reason in the row", async () => {
		const user = await open("es-ES");
		const filters = panel("Filtros");
		await user.click(filters.getByRole("button", { name: "Support" }));
		await user.click(
			filters.getByRole("button", { name: "Incluir posiciones secundarias" }),
		);
		const supports = players.filter((p) => p.role === "support").length;
		// Ayu and Zven play ADC, with 60 or more as support.
		expect(status("Jugadores")).toBe(`${supports + 2} de ${total} jugadores`);
		await user.type(screen.getByRole("searchbox"), "Zven");
		const row = within(rowOf("Zven"));
		expect(row.getByText("también Support, dominio 82")).toBeTruthy();
		// The cell still filters by the main position, and keeps its focus.
		const cell = row.getByRole("button", { name: "ADC" });
		await user.click(cell);
		expect(document.activeElement).toBe(cell);
		expect(row.queryByText("también Support, dominio 82")).toBeNull();
	});

	test("#1018: filters by league, and the team list keeps only its teams", async () => {
		const user = await open();
		await user.click(panel().getByRole("combobox", { name: "League" }));
		await user.click(await screen.findByRole("option", { name: /^LEC/ }));
		const teamsOf = new Set(
			real.match.teams.filter((t) => t.league === "LEC").map((t) => t.id),
		);
		const lec = players.filter((p) => teamsOf.has(p.team));
		expect(status()).toBe(`${lec.length} of ${total} players`);
		expect(
			within(screen.getByRole("list", { name: "Active filters" }))
				.getAllByRole("listitem")
				.map((chip) => chip.textContent),
		).toEqual(["League: LEC"]);
		await user.click(panel().getByRole("combobox", { name: "Team" }));
		expect(screen.queryByRole("option", { name: "Gen.G" })).toBeNull();
		expect(screen.getByRole("option", { name: "G2 Esports" })).toBeTruthy();
	});

	test("Young narrows the age slider and leaves out unknown ages", async () => {
		const user = await open();
		const known = players.map(ageOf).filter((age) => age !== undefined);
		const age = panel().getByRole("group", { name: "Age" });
		expect(age.textContent).toContain(
			`${Math.min(...known)} – ${Math.max(...known)}`,
		);
		await user.click(panel().getByRole("button", { name: "Young" }));
		expect(
			within(age)
				.getByRole("slider", { name: "Maximum age" })
				.getAttribute("aria-valuenow"),
		).toBe("21");
		const young = players.filter((p) => (ageOf(p) ?? 99) <= 21);
		expect(status()).toBe(`${young.length} of ${total} players`);
	});

	test("filters by a player's team or role from the table, as chips", async () => {
		const user = await open();
		await user.click(
			within(rowOf("Faker")).getByRole("button", { name: "T1" }),
		);
		const t1 = players.filter((p) => p.team === "T1");
		expect(status()).toBe(`${t1.length} of ${total} players`);
		await user.click(
			within(rowOf("Faker")).getByRole("button", { name: "Mid" }),
		);
		expect(bodyRows().map((row) => cellText(row, 0))).toEqual(
			t1.filter((p) => p.role === "mid").map((p) => p.handle),
		);
		const chips = screen.getByRole("list", { name: "Active filters" });
		expect(
			within(chips)
				.getAllByRole("listitem")
				.map((chip) => chip.textContent),
		).toEqual(["Role: Mid", "Team: T1"]);
		await user.click(panel().getByRole("button", { name: "Clear filters" }));
		expect(status()).toBe(`${total} of ${total} players`);
	});

	test("sorts by rating from its header", async () => {
		const user = await open();
		const rating = screen.getByRole("columnheader", { name: "Rating" });
		await user.click(within(rating).getByRole("button"));
		await user.click(within(rating).getByRole("button"));
		expect(rating.getAttribute("aria-sort")).toBe("descending");
		const best = Math.max(...players.map((p) => p.level));
		expect(cellText(bodyRows()[0] as HTMLTableRowElement, 6)).toMatch(
			new RegExp(`^${best}`),
		);
	});

	test("opens the big player card from a row and returns focus on Escape", async () => {
		const user = await open();
		const row = rowOf("Faker");
		await user.click(row);
		const card = within(
			screen.getByRole("dialog", { name: "Player card: Faker" }),
		);
		expect(card.getByRole("slider", { name: "Attributes" })).toBeTruthy();
		await user.keyboard("{Escape}");
		expect(
			screen.queryByRole("dialog", { name: "Player card: Faker" }),
		).toBeNull();
		expect(document.activeElement).toBe(row);
	});

	// Every column declares its width, so the space left over is spread over
	// all of them instead of leaving one wide gap.
	test("gives every column a width so the spacing between columns is even", async () => {
		await open();
		const widths = Array.from(document.querySelectorAll("colgroup col")).map(
			(col) => (col as HTMLElement).style.width,
		);
		expect(widths.length).toBeGreaterThan(0);
		expect(widths.every(Boolean)).toBe(true);
	});
});

test("#1839 I11: cell filters keep Enter and Space after a click", async () => {
	const user = await open();
	const filter = within(rowOf("Faker")).getByRole("button", { name: "T1" });
	let clicks = 0;
	filter.addEventListener("click", () => clicks++);
	await user.click(filter);
	expect(document.activeElement).toBe(filter);
	await user.keyboard("{Enter} ");
	expect(clicks).toBe(3);
	expect(screen.queryByRole("dialog")).toBeNull();
});
