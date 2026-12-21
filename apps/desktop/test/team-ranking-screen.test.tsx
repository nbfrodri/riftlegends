import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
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

test("a row of the ranking opens the club, whose «Ranking» shows its weeks", async () => {
	const [id] = careers.create({ name: "Forge 2026" });
	const db = new DatabaseSync(join(careers.folder(), `${id}.sqlite`));
	db.exec(`INSERT INTO projections_ranking_weeks VALUES
			(2026,2,'forge',1535,1),(2026,2,'shoal',1525,2),
			(2026,3,'shoal',1533,1),(2026,3,'forge',1527,2);
		INSERT INTO projections_ranking_series VALUES
			(2026,1,'shoal',3,'forge','rift-league','regular',1,0,1525,4900,16,10000,8)`);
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
	const shoal = within(table).getByRole("row", { name: /Shoal/ });
	shoal.focus();
	await user.keyboard("{Enter}");
	await screen.findByRole("heading", { level: 1, name: "Shoal" });
	expect(router.state.location.pathname).toBe("/carrera/equipo/shoal");
	await user.click(await screen.findByRole("radio", { name: "Ranking" }));
	const weeks = await screen.findByRole("table", { name: "Puesto por semana" });
	expect(within(weeks).getAllByRole("row")).toHaveLength(3);
	expect(screen.getByLabelText("Sube 1 puesto, del 2.º al 1.º")).toBeTruthy();
	expect(screen.getByText("Victoria 1 a 0 contra Forge")).toBeTruthy();
	expect(screen.getByText("Liga Rift, Regular")).toBeTruthy();
	expect(screen.queryByRole("table", { name: "Plantilla" })).toBeNull();
});

test("the exhibition season has no ranking to show", async () => {
	await renderWithCore(
		<RouterProvider router={createAppRouter("/sandbox/equipo/forge")} />,
		hostCore(),
	);
	expect(await screen.findByRole("radio", { name: "Staff" })).toBeTruthy();
	expect(screen.queryByRole("radio", { name: "Ranking" })).toBeNull();
});
