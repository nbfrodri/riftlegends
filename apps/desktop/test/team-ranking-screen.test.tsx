import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { RouterProvider } from "@tanstack/react-router";
import { act, cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import { careersCore } from "./careers-core";
import { fakeAssets } from "./fake-assets";
import { hostCore, renderWithCore } from "./season-core";

// Plan 51, U4: from the world ranking to a club's «Ranking» view.

afterEach(cleanup);
beforeEach(() => localStorage.clear());
const careers = careersCore();

/** Two closed weeks; Breakwater has no series and Shoal has six. */
const history = `
	INSERT INTO projections_ranking_weeks VALUES
		(2026,2,'forge',1535,1),(2026,2,'shoal',1525,2),(2026,2,'breakwater',1515,3),
		(2026,3,'shoal',1533,1),(2026,3,'breakwater',1530,2),(2026,3,'forge',1527,3);
	INSERT INTO projections_ranking_series
	SELECT 2026, value, 'shoal', 2 + (value > 4), 'forge', 'rift-league', 'regular',
		1, 0, 1525, 4900, 16, 10000, value FROM json_each('[1,2,3,4,5,6]');
`;

/** Opens `club` from its row of the world ranking, on its «Ranking» view. */
async function openRanking(club: string, sql = "") {
	const [id] = careers.create({ name: "Forge 2026" });
	const db = new DatabaseSync(join(careers.folder(), `${id}.sqlite`));
	db.exec(sql);
	db.close();
	const router = createAppRouter();
	const { core, careers: library } = careers.apis();
	await renderWithCore(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={router} />
		</AssetsProvider>,
		core,
		"es-ES",
		"fictional",
		library,
	);
	const user = userEvent.setup();
	await user.click(
		await within(
			await screen.findByRole("region", { name: "Carrera" }),
		).findByRole("button", { name: "Continuar" }),
	);
	const sidebar = await screen.findByRole("complementary", {
		name: "Barra lateral",
	});
	await user.click(within(sidebar).getByRole("button", { name: "Ranking" }));
	const table = await screen.findByRole("table", { name: "Ranking mundial" });
	const row = within(table).getByRole("row", { name: new RegExp(club) });
	const cells = within(row)
		.getAllByRole("cell")
		.map((cell) => cell.textContent);
	row.focus();
	await user.keyboard("{Enter}");
	await screen.findByRole("heading", { level: 1, name: club });
	await user.click(await screen.findByRole("radio", { name: "Ranking" }));
	await screen.findByText("Mejor", { selector: "dt" });
	const session = router.state.location.search.session as number;
	return { core, router, session, cells };
}
const term = (label: string) =>
	screen.getByText(label, { selector: "dt" }).nextElementSibling?.textContent;

test("a row of the ranking opens the club, with its weeks and its last five series", async () => {
	const { router } = await openRanking("Shoal", history);
	expect(router.state.location.pathname).toBe("/carrera/equipo/shoal");
	const weeks = await screen.findByRole("table", { name: "Puesto por semana" });
	expect(within(weeks).getAllByRole("row")).toHaveLength(3);
	expect(screen.getByLabelText("Sube 1 puesto, del 2.º al 1.º")).toBeTruthy();
	const list = screen.getByRole("list", { name: "Últimas series" });
	// Newest first: the first of the six is left out.
	expect(
		within(list)
			.getAllByLabelText(/^Gana/)
			.map((points) => points.getAttribute("aria-label")),
	).toEqual([6, 5, 4, 3, 2].map((points) => `Gana ${points} puntos`));
	expect(within(list).getAllByText("Liga Rift, Regular")).toHaveLength(5);
	expect(screen.queryByRole("table", { name: "Plantilla" })).toBeNull();
});

test("a club without series shows the place, points and best of its row", async () => {
	const { cells } = await openRanking("Breakwater", history);
	const [place, , , , points] = cells;
	expect([place, points, cells.at(-1)]).toEqual(["2", "1530", "2"]);
	expect(term("Puesto")).toBe(`${place}1`); // Its arrow: one place up.
	expect(term("Puntos")).toBe(points);
	expect(term("Mejor")).toBe(cells.at(-1));
	expect(screen.getByText("Sin series en semanas cerradas")).toBeTruthy();
});

test("the open view follows the days played", async () => {
	const { core, session } = await openRanking("Forge");
	expect(screen.queryByRole("application")).toBeNull();
	const answer = await core.send.mock.results.at(-1)?.value;
	let position = (answer as { position: number }).position;
	const send = async (kind: string, payload: object) => {
		const result = await core.send({
			v: CONTRACT_VERSION,
			kind,
			sessionId: session,
			expectedPosition: position,
			payload,
		} as never);
		if (!result.ok) throw new Error(`${kind}: ${JSON.stringify(result.error)}`);
		position = result.position;
		return result.facts;
	};
	const ask = async <T,>(kind: string) => {
		const result = await core.query({
			v: CONTRACT_VERSION,
			kind,
			sessionId: session,
			params: {},
		} as never);
		return (result as { view: T }).view;
	};
	await act(async () => {
		for (let guard = 0; guard < 60; guard++) {
			const { week } = await ask<{ week: number | null }>("career.ranking");
			if (week !== null) return;
			const { day } = await ask<{ day: number }>("season.overview");
			const pending = (await send("season.playDay", { day })).find(
				({ type }) => type === "competition.seriesPending",
			);
			if (pending)
				await send("season.simulateSeries", {
					series: (pending as unknown as { series: string }).series,
				});
		}
		throw new Error("no week closed");
	});
	expect(
		await screen.findByRole("application", { name: "Puesto por semana" }),
	).toBeTruthy();
	expect(screen.getByRole("list", { name: "Últimas series" })).toBeTruthy();
});

test("the exhibition season has no ranking to show", async () => {
	await renderWithCore(
		<RouterProvider router={createAppRouter("/sandbox/equipo/forge")} />,
		hostCore(),
	);
	expect(await screen.findByRole("radio", { name: "Staff" })).toBeTruthy();
	expect(screen.queryByRole("radio", { name: "Ranking" })).toBeNull();
});
