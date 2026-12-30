import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { createAppRouter } from "../src/renderer/router";
import { mySeries } from "../src/renderer/settings/my-series";
import { careersCore } from "./careers-core";
import { fakeAssets } from "./fake-assets";
import { renderWithCore } from "./season-core";

// Plan 14, O6 (#817), with the real core and a fictional career: «Continuar»
// stops at a board meeting when the season starts (the objectives) and after
// each verdict (one sentence each). Two verdicts on one day make one meeting,
// which the screen reader announces by its name and description.

afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	mySeries.set("stop");
});

const careers = careersCore();

type Apis = ReturnType<typeof careers.apis>;

interface Objective {
	id: string;
	kind: "placement" | "qualify";
	status: "pending" | "met" | "missed";
	[field: string]: unknown;
}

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
	const resume = async () =>
		user.click(
			await within(
				await screen.findByRole("region", { name: es ? "Carrera" : "Career" }),
			).findByRole("button", { name: es ? "Continuar" : "Continue" }),
		);
	await resume();
	const sidebar = () =>
		within(
			screen.getByRole("complementary", {
				name: es ? "Barra lateral" : "Sidebar",
			}),
		);
	await screen.findByRole("complementary");
	const session = () => router.state.location.search.session as number;
	const ask = async (kind: string, params: object = {}) => {
		const result: { ok: boolean; view?: unknown } = await apis.core.query({
			v: CONTRACT_VERSION,
			kind,
			sessionId: session(),
			params,
		});
		if (!result.ok) throw new Error(kind);
		return result.view as never;
	};
	const next = async () =>
		user.click(
			await sidebar().findByRole("button", {
				name: es ? "Continuar" : "Continue",
			}),
		);
	return { user, router, sidebar, ask, next, resume, ...apis };
}

const played = (apis: Apis) =>
	apis.core.send.mock.calls.filter(
		([command]) => command.kind === "season.playDay",
	).length;

/**
 * `career.overview` answers these objectives: `before` until a day is
 * played, `after` from then on.
 */
function withObjectives(apis: Apis, before: Objective[], after = before) {
	const query = apis.core.query.getMockImplementation();
	if (!query) throw new Error("no query");
	apis.core.query.mockImplementation(async (request) => {
		const result = (await query(request)) as { ok: boolean; view?: unknown };
		if (request.kind !== "career.overview" || !result.ok || !result.view)
			return result as never;
		const view = result.view as object;
		return {
			...result,
			view: { ...view, objectives: played(apis) ? after : before },
		} as never;
	});
	return apis;
}

const league = {
	id: "rift-league",
	kind: "placement",
	competition: "rift-league",
	target: "top4",
} as const;
const worlds = { id: "worlds", kind: "qualify", to: ["worlds"] } as const;

/** The element's logos are decorative and each one's competition is in `text`. */
function expectLogos(element: Element, text: string, count?: number) {
	const logos = element.querySelectorAll(
		'span[aria-hidden="true"] [role="img"]',
	);
	expect(logos.length).toBeGreaterThan(0);
	if (count !== undefined) expect(logos).toHaveLength(count);
	for (const logo of logos)
		expect(text).toContain(logo.getAttribute("aria-label"));
}

/** A dialog by name; a run to the user's series takes a while. */
const meeting = (name: string | RegExp, timeout = 5_000) =>
	screen.findByRole("dialog", { name }, { timeout });

describe("O6: the meeting at the start of the season", {
	timeout: 60_000,
}, () => {
	test("the first Continuar opens it with the objectives, before any day is played; closed, Continuar plays", async () => {
		careers.create({ name: "Forge 2026" });
		const opened = await openCareer();
		const { year, objectives } = (await opened.ask("career.overview")) as {
			year: number;
			objectives: Objective[];
		};
		await opened.next();

		const dialog = await meeting("Reunión con la directiva");
		expect(
			screen.getByRole("dialog", {
				name: "Reunión con la directiva",
				description: new RegExp(`^Objetivos de la temporada ${year}`),
			}),
		).toBe(dialog);
		const items = within(dialog).getAllByRole("listitem");
		expect(items).toHaveLength(objectives.length);
		expect(items[0]?.textContent).toContain("Liga Rift");
		expect(played(opened)).toBe(0);
		expect(opened.router.state.location.pathname).toBe("/carrera");
		// Each objective shows its competition's logo, decorative since the
		// text already names it.
		for (const item of items) expectLogos(item, item.textContent ?? "");

		await opened.user.click(
			within(dialog).getByRole("button", { name: "Cerrar" }),
		);
		expect(screen.queryByRole("dialog")).toBeNull();
		await opened.next();
		// No meeting again: the run goes on to the user's series.
		expect(await meeting(/^Tu serie contra /, 30_000)).toBeTruthy();
		expect(played(opened)).toBeGreaterThan(0);
		expect(screen.getAllByRole("dialog")).toHaveLength(1);
	});

	test("a reopened career whose season has started does not hold it again, nor verdicts given before it opened", async () => {
		careers.create({ name: "Forge 2026" });
		const resolved: Objective[] = [{ ...league, status: "met", placement: 2 }];
		const opened = await openCareer(
			"es-ES",
			withObjectives(careers.apis(), resolved),
		);
		await opened.next();
		const dialog = await meeting("Reunión con la directiva");
		// The start lists the objectives; no verdict sentence.
		expect(within(dialog).queryByText(/^Objetivo cumplido:/)).toBeNull();
		await opened.user.click(
			within(dialog).getByRole("button", { name: "Cerrar" }),
		);
		await opened.next();
		await meeting(/^Tu serie contra /, 30_000);
		expect(screen.getAllByRole("dialog")).toHaveLength(1);
		await opened.user.click(
			within(screen.getByRole("dialog")).getByRole("button", {
				name: "Cerrar",
			}),
		);

		await opened.user.click(
			opened.sidebar().getByRole("button", { name: "Menú principal" }),
		);
		await opened.resume();
		await screen.findByRole("heading", { level: 1, name: "Inicio" });
		await opened.next();
		await meeting(/^Tu serie contra /, 30_000);
		expect(screen.getAllByRole("dialog")).toHaveLength(1);
	});
});

describe.each([
	{
		locale: "es-ES",
		title: "Reunión con la directiva",
		close: "Cerrar",
		series: /^Tu serie contra /,
		met: "Objetivo cumplido: acabar entre los cuatro primeros en Liga Rift. Acabasteis en el puesto 3.",
		missed: "Objetivo no cumplido: clasificarse para Worlds.",
		kept: "Seguirás en el cargo.",
		near: /puesto 5\. A un puesto Confianza: 3$/,
		far: /clasificarse para Worlds\. Confianza: 60$/,
		best: /puesto 1\. Campeones Confianza sin cambios$/,
	},
	{
		locale: "en-US",
		title: "Board meeting",
		close: "Close",
		series: /^Your series against /,
		met: "Objective met: finish in the top 4 in the Rift League. You finished in position 3.",
		missed: "Objective missed: qualify for Worlds.",
		kept: "You keep your job.",
		near: /position 5\. One place short Trust: 3$/,
		far: /qualify for Worlds\. Trust: 60$/,
		best: /position 1\. Champions Trust unchanged$/,
	},
])("O6: verdicts in $locale", ({ locale, title, close, series, ...says }) => {
	test("two verdicts on one day make one meeting with both, announced, before the user's series", {
		timeout: 60_000,
	}, async () => {
		careers.create({ name: "Forge 2026" });
		const pending: Objective[] = [
			{ ...league, status: "pending" },
			{ ...worlds, status: "pending" },
		];
		const opened = await openCareer(
			locale,
			withObjectives(careers.apis(), pending, [
				{ ...league, status: "met", placement: 3 },
				{ ...worlds, status: "missed", qualified: null },
			]),
		);
		await opened.next();
		const start = await meeting(title);
		expect(within(start).getAllByRole("listitem")).toHaveLength(2);
		await opened.user.click(within(start).getByRole("button", { name: close }));

		await opened.next();
		await waitFor(
			() =>
				expect(
					screen.getByRole("dialog", {
						name: title,
						description: `${says.met} ${says.missed} ${says.kept}`,
					}),
				).toBeTruthy(),
			{ timeout: 30_000 },
		);
		// One meeting; the user's series waits behind it.
		const given = screen.getByRole("dialog").querySelectorAll("p");
		for (const verdict of [...given].slice(0, 2))
			expectLogos(verdict, verdict.textContent ?? "", 1);
		expect(screen.getAllByRole("dialog")).toHaveLength(1);
		await opened.user.click(
			within(screen.getByRole("dialog")).getByRole("button", {
				name: close,
			}),
		);
		expect(await meeting(series)).toBeTruthy();
		expect(screen.getAllByRole("dialog")).toHaveLength(1);
	});

	test.each([
		[
			"a miss, near or far",
			{ status: "missed", placement: 5, grade: "onePlace", moved: -333 },
			says.near,
		],
		// At full trust there is nothing to give back, not even for a title.
		[
			"a title that moves nothing",
			{ status: "met", placement: 1, grade: "champion", moved: 0 },
			says.best,
		],
	] as const)(
		"a verdict says how near it was and what it moved the trust: %s (#2236)",
		{
			timeout: 60_000,
		},
		async (_, verdict, how) => {
			careers.create({ name: "Forge 2026" });
			const pending: Objective[] = [
				{ ...league, status: "pending" },
				{ ...worlds, status: "pending" },
			];
			const opened = await openCareer(
				locale,
				withObjectives(careers.apis(), pending, [
					{ ...league, ...verdict },
					{ ...worlds, status: "missed", qualified: null, moved: -6000 },
				]),
			);
			await opened.next();
			await opened.user.click(
				within(await meeting(title)).getByRole("button", { name: close }),
			);
			await opened.next();
			await waitFor(
				() => {
					const given = screen.getByRole("dialog").querySelectorAll("p");
					expect(given[0]?.textContent).toMatch(how);
					expect(given[1]?.textContent).toMatch(says.far);
				},
				{ timeout: 30_000 },
			);
		},
	);
});
