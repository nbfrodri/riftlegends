import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { loadRealContent } from "@rift-legends/core";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import { careersCore } from "./careers-core";
import { fakeAssets, testCatalog } from "./fake-assets";
import { renderWithCore } from "./season-core";

// Plan 14, K2 (#814): inside a career, Mercado, Campeones, Base de datos and
// the competition screens read the career's copy of the content, not the
// app's. The app runs on the real content and the career copied the
// fictional one, so reading the app's would show other teams, or ids.

afterEach(cleanup);
beforeEach(() => localStorage.clear());

const careers = careersCore();
/** The cache holds every real champion, so the app opens on the real content. */
const catalog = testCatalog(loadRealContent().draft.champions.map((c) => c.id));

/** «Continuar» into a fictional career with the app on the real content. */
async function openCareer() {
	careers.create({ name: "Forge 2026" });
	const apis = careers.apis();
	const router = createAppRouter();
	await renderWithCore(
		<AssetsProvider
			api={fakeAssets({ state: "ready", version: "16.23" }, catalog).api}
		>
			<RouterProvider router={router} />
		</AssetsProvider>,
		apis.core,
		"es-ES",
		"real",
		apis.careers,
	);
	const user = userEvent.setup();
	await user.click(
		await within(
			await screen.findByRole("region", { name: "Carrera" }),
		).findByRole("button", { name: "Continuar" }),
	);
	const sidebar = within(
		await screen.findByRole("complementary", { name: "Barra lateral" }),
	);
	const session = router.state.location.search.session as number;
	const ask = async (kind: string, params: object = {}) => {
		const result: { ok: boolean; view?: unknown } = await apis.core.query({
			v: CONTRACT_VERSION,
			kind,
			sessionId: session,
			params,
		} as never);
		if (!result.ok) throw new Error(kind);
		return result.view as never;
	};
	const database: {
		teams: { id: string; name: string }[];
		players: { handle: string }[];
	} = await ask("content.database");
	return { user, sidebar, router, session, core: apis.core, database };
}

test("K2: Mercado lists the career's players and teams in its session", async () => {
	const { user, sidebar, core, database } = await openCareer();
	await user.click(sidebar.getByRole("button", { name: "Mercado" }));
	const players = await screen.findByRole("region", { name: "Jugadores" });
	const total = database.players.length;
	expect((await within(players).findByRole("status")).textContent).toBe(
		`${total} de ${total} jugadores`,
	);
	const [first] = database.players;
	expect(within(players).getAllByText(first?.handle as string)).not.toEqual([]);
	// No session of its own: the career's answers.
	expect(core.open.mock.calls.map(([module]) => module)).toEqual(["career"]);
});

test("K2: Base de datos shows the career's teams", async () => {
	const { user, sidebar, core, database } = await openCareer();
	await user.click(sidebar.getByRole("button", { name: "Base de datos" }));
	await user.click(await screen.findByRole("radio", { name: "Equipos" }));
	const list = within(
		await screen.findByRole("list", { name: "Todos los equipos" }),
	);
	expect(
		list.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
	).toEqual(expect.arrayContaining(database.teams.map(({ name }) => name)));
	expect(core.open.mock.calls.map(([module]) => module)).toEqual(["career"]);
});

test("K2: Campeones shows the career's champions, which need no real portraits", async () => {
	const { user, sidebar, core } = await openCareer();
	await user.click(sidebar.getByRole("button", { name: "Campeones" }));
	const tier = await screen.findByRole("region", { name: "Tier S" });
	expect(within(tier).getByRole("button", { name: "Cragbell" })).toBeTruthy();
	await user.click(within(tier).getByRole("button", { name: "Cragbell" }));
	expect(
		await screen.findByRole("region", {
			name: "Ficha de campeón: Cragbell",
		}),
	).toBeTruthy();
	expect(core.open.mock.calls.map(([module]) => module)).toEqual(["career"]);
});

test("#1580: Campeones in a career has no quick-draft tier note", async () => {
	const { user, sidebar } = await openCareer();
	await user.click(sidebar.getByRole("button", { name: "Campeones" }));
	await screen.findByRole("region", { name: "Tier S" });
	expect(screen.queryByText(/Tier list del draft rápido/)).toBeNull();
});

test("K2: Competición names the career's teams, not their ids", async () => {
	const { user, sidebar, database } = await openCareer();
	await user.click(sidebar.getByRole("button", { name: "Competición" }));
	await user.click(
		within(
			(await screen.findAllByRole("listitem"))[0] as HTMLElement,
		).getAllByRole("button")[0] as HTMLElement,
	);
	await screen.findByRole("button", { name: "Volver a Competición" });
	const rival = database.teams.find(({ id }) => id !== "forge");
	expect(
		(await screen.findAllByText(rival?.name as string)).length,
	).toBeGreaterThan(0);
	expect(screen.queryByText(rival?.id as string)).toBeNull();
});
