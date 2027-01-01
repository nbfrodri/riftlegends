import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import { draftTimer } from "../src/renderer/settings/draft-timer";
import { mySeries } from "../src/renderer/settings/my-series";
import { careersCore } from "./careers-core";
import { fakeAssets } from "./fake-assets";
import { quickOdds } from "./quick-odds";
import { renderWithCore } from "./season-core";

// Plan 14, #816, with the real core and a fictional career: «Continuar» stops
// at the user's series and opens its pre-series (S1); «Jugar el draft» plays
// it with the draft flow, which a reopened career finds at the same step (S2);
// «Que lo juegue el coach» plays it once and opens its result (S3).

beforeEach(quickOdds);
afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	mySeries.set("stop");
});

const careers = careersCore();

interface Next {
	series: string;
	competition: string;
	stage: string;
	bestOf?: number;
	fearless: string;
	opponent: string;
}

type Apis = ReturnType<typeof careers.apis>;

/** Opens the menu with one saved career and «Continuar» into it. */
async function openCareer(locale = "es-ES", apis: Apis = careers.apis()) {
	const router = createAppRouter();
	await renderWithCore(
		<AssetsProvider api={fakeAssets().api}>
			<RouterProvider router={router} />
		</AssetsProvider>,
		apis.core,
		locale,
		"fictional",
		apis.careers,
	);
	const user = userEvent.setup();
	const es = locale === "es-ES";
	await user.click(
		await within(
			await screen.findByRole("region", { name: es ? "Carrera" : "Career" }),
		).findByRole("button", { name: es ? "Continuar" : "Continue" }),
	);
	const sidebar = within(
		await screen.findByRole("complementary", {
			name: es ? "Barra lateral" : "Sidebar",
		}),
	);
	// The season opens with the board's meeting (#817).
	await user.click(
		await sidebar.findByRole("button", { name: es ? "Continuar" : "Continue" }),
	);
	await user.click(
		within(
			await screen.findByRole("dialog", {
				name: es ? "Reunión con la directiva" : "Board meeting",
			}),
		).getByRole("button", { name: es ? "Cerrar" : "Close" }),
	);
	const session = () => router.state.location.search.session as number;
	const ask = async (kind: string, params: object = {}) => {
		const result: { ok: boolean; view?: unknown } = await apis.core.query({
			v: CONTRACT_VERSION,
			kind,
			sessionId: session(),
			params,
		} as never);
		if (!result.ok) throw new Error(kind);
		return result.view as never;
	};
	const teamName = async (id: string) =>
		(
			(await ask("content.database")) as {
				teams: { id: string; name: string }[];
			}
		).teams.find((team) => team.id === id)?.name as string;
	return { user, router, sidebar, session, ask, teamName, ...apis };
}

type Opened = Awaited<ReturnType<typeof openCareer>>;

/** «Continuar» to the user's series: its pre-series opens. */
async function toPreSeries({ user, sidebar }: Opened, name = "Continuar") {
	await user.click(await sidebar.findByRole("button", { name }));
	return within(await screen.findByRole("dialog", {}, { timeout: 60_000 }));
}

const sent = (apis: Apis, kind: string) =>
	apis.core.send.mock.calls
		.map(([command]) => command)
		.filter((command) => command.kind === kind);

describe("S1: the pre-series", { timeout: 60_000 }, () => {
	test("shows the rival, where, Bo and fearless, both forms and, the first time, that they have not met", async () => {
		careers.create({ name: "Forge 2026" });
		const opened = await openCareer();
		const { next } = (await opened.ask("career.overview")) as { next: Next };
		const rival = await opened.teamName(next.opponent);
		const forge = await opened.teamName("forge");
		const dialog = await toPreSeries(opened);
		expect(dialog.getByText("Probabilidad de ganar la serie")).toBeTruthy();
		expect(
			await dialog.findByText(/^(Favorito|Igualado|No favorito)$/, {
				selector: "strong",
			}),
		).toBeTruthy();

		expect(
			screen.getByRole("dialog", { name: `Tu serie contra ${rival}` }),
		).toBeTruthy();
		expect(dialog.getByText(forge)).toBeTruthy();
		expect(dialog.getByText(rival)).toBeTruthy();
		expect(
			dialog.getByText(
				new RegExp(`^Liga Rift, .+, Bo${next.bestOf}, fearless hard$`),
			),
		).toBeTruthy();
		// Neither has played yet: no form to show.
		expect(dialog.getAllByText("Sin series")).toHaveLength(2);
		expect(
			dialog.getByText("Primer enfrentamiento de la temporada."),
		).toBeTruthy();
		expect(dialog.getByRole("button", { name: "Jugar el draft" })).toBeTruthy();
		expect(
			dialog.getByRole("button", { name: "Que lo juegue el coach" }),
		).toBeTruthy();
	});

	test("«Cerrar» is a bordered secondary button, like «Que lo juegue el coach» (#1175)", async () => {
		careers.create({ name: "Forge 2026" });
		const opened = await openCareer();
		const dialog = await toPreSeries(opened);
		const close = dialog.getByRole("button", { name: "Cerrar" });
		const delegate = dialog.getByRole("button", {
			name: "Que lo juegue el coach",
		});
		expect(close.className).toContain("border-2");
		expect(close.className).toContain("border-line");
		expect(close.className).toBe(delegate.className);
	});

	test("says the season's head-to-head when they have met", async () => {
		careers.create({ name: "Forge 2026" });
		const apis = careers.apis();
		const query = apis.core.query.getMockImplementation();
		if (!query) throw new Error("no query");
		apis.core.query.mockImplementation(async (request) =>
			request.kind === "career.headToHead"
				? ({
						ok: true,
						view: { year: 2026, series: [1, 0], games: [2, 1] },
					} as never)
				: query(request),
		);
		const opened = await openCareer("es-ES", apis);
		const dialog = await toPreSeries(opened);
		expect(
			await dialog.findByText(
				"Esta temporada: 1 – 0 en series y 2 – 1 en partidas.",
			),
		).toBeTruthy();
		const { next } = (await opened.ask("career.overview")) as { next: Next };
		expect(
			apis.core.query.mock.calls.some(
				([request]) =>
					request.kind === "career.headToHead" &&
					(request.params as { opponent: string }).opponent === next.opponent,
			),
		).toBe(true);
	});

	test("in English", async () => {
		careers.create({ name: "Forge 2026" });
		const opened = await openCareer("en-US");
		const { next } = (await opened.ask("career.overview")) as { next: Next };
		const rival = await opened.teamName(next.opponent);
		const dialog = await toPreSeries(opened, "Continue");
		expect(
			screen.getByRole("dialog", { name: `Your series against ${rival}` }),
		).toBeTruthy();
		expect(dialog.getByText("First meeting this season.")).toBeTruthy();
		expect(dialog.getByRole("button", { name: "Play the draft" })).toBeTruthy();
		expect(
			dialog.getByRole("button", { name: "Let the coach play it" }),
		).toBeTruthy();
	});

	test("closed, Continuar says the series waits and opens the pre-series again", async () => {
		careers.create({ name: "Forge 2026" });
		const opened = await openCareer();
		const { next } = (await opened.ask("career.overview")) as { next: Next };
		const rival = await opened.teamName(next.opponent);
		const dialog = await toPreSeries(opened);
		await opened.user.click(dialog.getByRole("button", { name: "Cerrar" }));
		expect(screen.queryByRole("dialog")).toBeNull();
		const days = sent(opened, "season.playDay").length;
		const waiting = opened.sidebar.getByRole("button", {
			name: "Continuar",
			description: `Tu serie contra ${rival} está pendiente.`,
		});
		expect(waiting.getAttribute("aria-disabled")).not.toBe("true");
		await opened.user.click(waiting);
		expect(await screen.findByRole("dialog")).toBeTruthy();
		expect(sent(opened, "season.playDay")).toHaveLength(days);
	});

	// #1830: the pre-series is a native modal, so an alert outside the top
	// layer would stay inert under it.
	test("a choice that cannot be saved says so over the pre-series, by keyboard too, and leaves it open", async () => {
		careers.create({ name: "Forge 2026" });
		const opened = await openCareer();
		const { user, core } = opened;
		const preSeries = await toPreSeries(opened);
		core.send.mockResolvedValueOnce({
			ok: false,
			error: { code: "save-failed", params: { reason: "disk-full" } },
		});
		await user.click(
			preSeries.getByRole("button", { name: "Que lo juegue el coach" }),
		);
		const alert = await screen.findByRole("alertdialog", {
			name: "No se pudo guardar",
		});
		expect(alert.matches("dialog[open]")).toBe(true);
		expect(alert.textContent).toContain("El disco está lleno.");
		await waitFor(() =>
			expect(document.activeElement).toBe(
				within(alert).getByRole("button", { name: "Entendido" }),
			),
		);
		await user.keyboard("{Enter}");
		await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
		expect(preSeries.getByRole("alert").textContent).toBe(
			"No se pudo guardar la carrera. El disco está lleno.",
		);
		await waitFor(() =>
			expect(
				preSeries
					.getByRole("button", { name: "Jugar el draft" })
					.hasAttribute("disabled"),
			).toBe(false),
		);
	});
});

describe("S2: «Jugar el draft»", { timeout: 60_000 }, () => {
	test("plays the series with the timer of Ajustes in the draft flow, inside the career", async () => {
		draftTimer.set({ enabled: true, seconds: 20 });
		careers.create({ name: "Forge 2026" });
		const opened = await openCareer();
		const { next } = (await opened.ask("career.overview")) as { next: Next };
		const dialog = await toPreSeries(opened);
		await opened.user.click(
			dialog.getByRole("button", { name: "Jugar el draft" }),
		);
		await screen.findByRole("heading", { level: 1, name: "Lado y orden" });
		expect(screen.queryByRole("dialog")).toBeNull();
		// The dialog's preview outlives the start of its own series (#1783).
		const previews = opened.core.query.mock.calls.flatMap(([query], i) =>
			query.kind === "match.preview"
				? [opened.core.query.mock.results[i]?.value]
				: [],
		);
		expect(previews.length).toBeGreaterThan(1);
		for (const answer of await Promise.all(previews))
			expect(answer).toMatchObject({ ok: true });
		expect(sent(opened, "season.playSeries").map((c) => c.payload)).toEqual([
			{ series: next.series, timer: true },
		]);
		expect(
			screen.getByRole("navigation", { name: "Estás aquí" }).textContent,
		).toContain("Carrera");
		// While it is played the career waits: no Continuar, no other screens.
		expect(
			opened.sidebar
				.getByRole("button", {
					name: "Continuar",
					description: "Tu serie está en juego.",
				})
				.getAttribute("aria-disabled"),
		).toBe("true");
		expect(
			opened.sidebar
				.getByRole("button", {
					name: "Plantilla",
					description: "Tu serie está en juego.",
				})
				.getAttribute("aria-disabled"),
		).toBe("true");
	});

	test("closed mid-draft, the career reopens at the same step", async () => {
		careers.create({ name: "Forge 2026" });
		const apis = careers.apis();
		const opened = await openCareer("es-ES", apis);
		const dialog = await toPreSeries(opened);
		await opened.user.click(
			dialog.getByRole("button", { name: "Jugar el draft" }),
		);
		await screen.findByRole("heading", { level: 1, name: "Lado y orden" });
		const before = await opened.ask("draft.view");

		await opened.user.click(
			opened.sidebar.getByRole("button", { name: "Menú principal" }),
		);
		await opened.user.click(
			await screen.findByRole("button", { name: "Salir al menú" }),
		);
		await opened.user.click(
			await within(
				await screen.findByRole("region", { name: "Carrera" }),
			).findByRole("button", { name: "Continuar" }),
		);
		await screen.findByRole("heading", { level: 1, name: "Lado y orden" });
		expect(await opened.ask("draft.view")).toEqual(before);
		expect(screen.queryByRole("heading", { name: "Inicio" })).toBeNull();
		expect(sent(apis, "season.playSeries")).toHaveLength(1);
	});
});

describe("S3: «Que lo juegue el coach»", { timeout: 60_000 }, () => {
	test("plays it once, even clicked twice, and opens its result; Volver goes to Inicio", async () => {
		careers.create({ name: "Forge 2026" });
		const opened = await openCareer();
		const { next } = (await opened.ask("career.overview")) as { next: Next };
		const dialog = await toPreSeries(opened);
		const coach = dialog.getByRole("button", {
			name: "Que lo juegue el coach",
		});
		await opened.user.dblClick(coach);
		await waitFor(() =>
			expect(decodeURIComponent(opened.router.state.location.pathname)).toBe(
				`/carrera/serie/${next.series}`,
			),
		);
		expect(sent(opened, "season.simulateSeries").map((c) => c.payload)).toEqual(
			[{ series: next.series }],
		);
		expect(screen.queryByRole("dialog")).toBeNull();
		const schedule = (await opened.ask("competition.schedule", {
			team: "forge",
		})) as { id: string; status: string }[];
		expect(schedule.find(({ id }) => id === next.series)?.status).toBe(
			"played",
		);
		await opened.user.click(
			await screen.findByRole("button", { name: "Volver" }),
		);
		await screen.findByRole("heading", { level: 1, name: "Inicio" });
		expect(
			opened.sidebar
				.getByRole("button", { name: "Continuar" })
				.getAttribute("aria-disabled"),
		).not.toBe("true");

		// The next pre-series shows the form: the series just played.
		const forge = await opened.teamName("forge");
		const again = await toPreSeries(opened);
		const form = again.getByRole("list", { name: `Forma de ${forge}` });
		expect(within(form).getAllByRole("listitem")).toHaveLength(1);
	});
});
