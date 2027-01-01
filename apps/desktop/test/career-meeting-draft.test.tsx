import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import type { SeriesStep } from "../src/renderer/careers/career-series";
import { createAppRouter } from "../src/renderer/router";
import { mySeries } from "../src/renderer/settings/my-series";
import { careersCore } from "./careers-core";
import { fakeAssets } from "./fake-assets";
import { renderWithCore } from "./season-core";

// Plan 14, O6 (#817), user's decision of 02-12: when the user's own series,
// played with the draft or handed to the coach, gives a verdict, the board
// meets as soon as its result goes back to Inicio, without waiting for
// «Continuar». The draft flow is a stub with its exit button; the core is real.

vi.mock("../src/renderer/careers/career-series", async (actual) => ({
	...(await actual<object>()),
	CareerSeries: ({
		onExit,
		onStep,
	}: {
		onExit: () => void;
		onStep?: (step: SeriesStep) => void;
	}) => (
		<>
			<button
				type="button"
				onClick={() =>
					onStep?.({
						stage: "result",
						game: 1,
						over: true,
						presentation: null,
					})
				}
			>
				Ver resultado
			</button>
			<button type="button" onClick={onExit}>
				Volver a Inicio
			</button>
		</>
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

/** `career.overview` resolves the league once `kind` plays the user's series. */
function verdictAfter(apis: Apis, kind: string) {
	const query = apis.core.query.getMockImplementation();
	if (!query) throw new Error("no query");
	apis.core.query.mockImplementation(async (request) => {
		const result = (await query(request)) as { ok: boolean; view?: unknown };
		if (request.kind !== "career.overview" || !result.ok || !result.view)
			return result as never;
		const objectives = sent(apis, kind)
			? [{ ...league, status: "missed", placement: 6 }]
			: [{ ...league, status: "pending" }];
		return {
			...result,
			view: { ...(result.view as object), objectives },
		} as never;
	});
	return apis;
}

const verdict = {
	name: "Reunión con la directiva",
	description:
		"Objetivo no cumplido: acabar entre los cuatro primeros en Liga Rift. Acabasteis en el puesto 6. Seguirás en el cargo.",
};

/** Into the career, past the opening meeting, to the user's pre-series. */
async function toPreSeries(kind: string) {
	careers.create({ name: "Forge 2026" });
	const apis = verdictAfter(careers.apis(), kind);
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
	await user.click(sidebar.getByRole("button", { name: "Continuar" }));
	await user.click(
		within(await screen.findByRole("dialog", { name: verdict.name })).getByRole(
			"button",
			{ name: "Cerrar" },
		),
	);
	await user.click(sidebar.getByRole("button", { name: "Continuar" }));
	const dialog = within(
		await screen.findByRole(
			"dialog",
			{ name: /^Tu serie contra / },
			{ timeout: 30_000 },
		),
	);
	return { apis, router, user, dialog };
}

test("O6: a verdict of the user's drafted series opens the meeting back on Inicio, without Continuar", async () => {
	const { apis, router, user, dialog } = await toPreSeries("season.playSeries");
	await user.click(dialog.getByRole("button", { name: "Jugar el draft" }));
	const days = sent(apis, "season.playDay");

	await user.click(
		await screen.findByRole("button", { name: "Volver a Inicio" }),
	);
	expect(await screen.findByRole("dialog", verdict)).toBeTruthy();
	expect(router.state.location.pathname).toBe("/carrera");
	expect(sent(apis, "season.playDay")).toBe(days);
}, 60_000);

test("O6: so does a verdict of the series handed to the coach, once its result goes back to Inicio", async () => {
	const { apis, router, user, dialog } = await toPreSeries(
		"season.simulateSeries",
	);
	await user.click(
		dialog.getByRole("button", { name: "Que lo juegue el coach" }),
	);
	const back = await screen.findByRole("button", { name: "Volver" });
	// The result shows first; the meeting waits for Inicio.
	expect(router.state.location.pathname).toMatch(/^\/carrera\/serie\//);
	expect(screen.queryByRole("dialog")).toBeNull();
	const days = sent(apis, "season.playDay");

	await user.click(back);
	expect(await screen.findByRole("dialog", verdict)).toBeTruthy();
	expect(router.state.location.pathname).toBe("/carrera");
	expect(sent(apis, "season.playDay")).toBe(days);
}, 60_000);

test.each([
	["Calendario", "/carrera/calendario"],
	["Mi club", "/carrera/equipo/forge"],
	["Inicio", "/carrera"],
	["Continuar", "/carrera"],
])(
	"#2239: %s closes the decided series and shows the verdict once",
	async (action, path) => {
		const { user, dialog, apis, router } =
			await toPreSeries("season.playSeries");
		await user.click(dialog.getByRole("button", { name: "Jugar el draft" }));
		const days = sent(apis, "season.playDay");
		await user.click(
			await screen.findByRole("button", { name: "Ver resultado" }),
		);
		const sidebar = within(screen.getByRole("complementary"));
		await user.click(sidebar.getByRole("button", { name: action }));
		const meeting = await screen.findByRole("dialog", verdict);
		expect(router.state.location.pathname).toBe(path);
		expect(
			screen.queryByRole("button", { name: "Volver a Inicio" }),
		).toBeNull();
		await user.click(within(meeting).getByRole("button", { name: "Cerrar" }));
		await user.click(sidebar.getByRole("button", { name: "Inicio" }));
		await screen.findByRole("heading", { level: 1, name: "Inicio" });
		expect(screen.queryByRole("dialog", verdict)).toBeNull();
		expect(sent(apis, "season.playDay")).toBe(days);
	},
	60_000,
);
