import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import { mySeries } from "../src/renderer/settings/my-series";
import { careersCore } from "./careers-core";
import { fakeAssets } from "./fake-assets";
import { renderWithCore } from "./season-core";

// Plan 14, O6 (#817), user's decision of 02-12: when the user's own series,
// played with the draft, gives a verdict, the board meets as soon as its
// result goes back to Inicio, without waiting for «Continuar». The draft flow
// is a stub with its exit button; the core is real.

vi.mock("../src/renderer/careers/career-series", async (actual) => ({
	...(await actual<object>()),
	CareerSeries: ({ onExit }: { onExit: () => void }) => (
		<button type="button" onClick={onExit}>
			Volver a Inicio
		</button>
	),
}));

afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	mySeries.set("stop");
});

const careers = careersCore();
type Apis = ReturnType<typeof careers.apis>;

const sent = (apis: Apis, kind: string) =>
	apis.core.send.mock.calls.filter(([command]) => command.kind === kind).length;

const league = {
	id: "rift-league",
	kind: "placement",
	competition: "rift-league",
	target: "top4",
} as const;

/** `career.overview` resolves the league once the user's series is played. */
function verdictAfterTheDraft(apis: Apis) {
	const query = apis.core.query.getMockImplementation();
	if (!query) throw new Error("no query");
	apis.core.query.mockImplementation(async (request) => {
		const result = (await query(request)) as { ok: boolean; view?: unknown };
		if (request.kind !== "career.overview" || !result.ok || !result.view)
			return result as never;
		const objectives = sent(apis, "season.playSeries")
			? [{ ...league, status: "missed", placement: 6 }]
			: [{ ...league, status: "pending" }];
		return {
			...result,
			view: { ...(result.view as object), objectives },
		} as never;
	});
	return apis;
}

test("O6: a verdict of the user's drafted series opens the meeting back on Inicio, without Continuar", async () => {
	careers.create({ name: "Forge 2026" });
	const apis = verdictAfterTheDraft(careers.apis());
	const router = createAppRouter();
	await renderWithCore(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={router} />
		</AssetsProvider>,
		apis.core,
		"es-ES",
		"fictional",
		apis.careers,
	);
	const user = userEvent.setup();
	await user.click(
		await within(
			await screen.findByRole("region", { name: "Carrera" }),
		).findByRole("button", { name: "Continuar" }),
	);
	const sidebar = within(await screen.findByRole("complementary"));
	const close = async (name: string | RegExp) =>
		user.click(
			within(
				await screen.findByRole("dialog", { name }, { timeout: 30_000 }),
			).getByRole("button", { name: "Cerrar" }),
		);
	await user.click(sidebar.getByRole("button", { name: "Continuar" }));
	await close("Reunión con la directiva");
	await user.click(sidebar.getByRole("button", { name: "Continuar" }));
	await user.click(
		within(
			await screen.findByRole(
				"dialog",
				{ name: /^Tu serie contra / },
				{ timeout: 30_000 },
			),
		).getByRole("button", { name: "Jugar el draft" }),
	);
	const days = sent(apis, "season.playDay");

	await user.click(
		await screen.findByRole("button", { name: "Volver a Inicio" }),
	);
	expect(
		await screen.findByRole("dialog", {
			name: "Reunión con la directiva",
			description:
				"Objetivo no cumplido: acabar entre los cuatro primeros en Liga Rift. Acabasteis en el puesto 6.",
		}),
	).toBeTruthy();
	expect(router.state.location.pathname).toBe("/carrera");
	expect(sent(apis, "season.playDay")).toBe(days);
}, 60_000);
