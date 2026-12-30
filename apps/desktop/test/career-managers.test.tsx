import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { mySeries } from "../src/renderer/settings/my-series";
import { careersCore, type SavedState } from "./careers-core";
import { openCareer, openMessage } from "./open-career";

// Plan 52, V1 and V3 (#1762), with the real core and a fictional career: the
// manager on each club's page, their trajectory in the user's own page, and
// the sackings and takeovers told on Inicio.

afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	mySeries.set("simulate");
});

const careers = careersCore();

function saved(change: (state: SavedState) => void = () => {}) {
	const [id] = careers.create({ name: "Forge 2026", league: 4 });
	careers.edit(id as string, change);
	return id as string;
}

const offerOf = (team: string) => ({
	offerId: `offer-2026-0-${team}`,
	team,
	expires: 300,
	kind: "vacancy" as const,
});

type Managers = NonNullable<SavedState["managers"]>;
/** The saved managers, with the one of `team` changed. */
const withManager = (
	team: string,
	change: Partial<Managers[number]>,
	state: SavedState,
) => {
	state.managers = (state.managers ?? []).map((manager) =>
		manager.team === team ? { ...manager, ...change } : manager,
	);
};

const known = { nick: "Vexel", nationality: "KR", profile: "buyer" };

const WORDS = {
	"es-ES": {
		open: "Ver trayectoria",
		profileLabel: "Perfil",
		profile: "Comprador",
		about: "Ficha aunque no tenga hueco y mira menos el precio.",
		reputation: "Reputación",
		since: "En el club desde",
		country: "Corea del Sur",
	},
	"en-US": {
		open: "See track record",
		profileLabel: "Profile",
		profile: "Buyer",
		about: "Signs players even without a gap and cares less about the price.",
		reputation: "Reputation",
		since: "At the club since",
		country: "South Korea",
	},
} as const;

/** The strip of the club's page with its manager. */
const strip = () => screen.findByRole("region", { name: "Manager" });
const goTo = (
	router: Awaited<ReturnType<typeof openCareer>>["router"],
	team: string,
) => router.navigate({ to: "/carrera/equipo/$team", params: { team } });
/** The value of a term of the strip. */
const term = (box: HTMLElement, label: string) =>
	within(box).getByText(label, { selector: "dt" }).nextElementSibling
		?.textContent;

describe("V1: the manager on the club's page", () => {
	test.each(["es-ES", "en-US"] as const)(
		"shows who, profile, reputation and since when, and opens their trajectory (%s)",
		async (locale) => {
			saved((state) => withManager("shoal", known, state));
			const { router, user } = await openCareer(careers, locale);
			await goTo(router, "shoal");
			const words = WORDS[locale];
			const box = await strip();
			expect(within(box).getByText("Vexel")).toBeTruthy();
			expect(
				within(box).getByRole("img", { name: words.country }),
			).toBeTruthy();
			// The strip keeps one line (1280x720): the sentence is in its tooltip.
			expect(term(box, words.profileLabel)).toBe(words.profile);
			expect(within(box).queryByText(words.about)).toBeNull();
			const profile = within(box).getByText(words.profile);
			expect(profile.getAttribute("data-tooltip")).toBe(words.about);
			expect(profile.tabIndex).toBe(0);
			expect(term(box, words.reputation)).toMatch(/^\d[\d.,]*$/);
			expect(term(box, words.since)).toBe("2026");

			await user.click(within(box).getByRole("button", { name: words.open }));
			await screen.findByRole("heading", { level: 1, name: "Vexel" });
			const clubs = within(
				await screen.findByRole("region", {
					name: locale === "es-ES" ? "Clubes" : "Clubs",
				}),
			);
			expect(clubs.getAllByRole("row")).toHaveLength(2);
			expect(clubs.getByText("Shoal")).toBeTruthy();
			expect(
				within(
					screen.getByRole("region", { name: words.profileLabel }),
				).getByText(words.about),
			).toBeTruthy();
			// Nobody keeps the verdicts of an AI club: neither a column nor a total.
			expect(
				screen.queryByText(locale === "es-ES" ? "Objetivos" : "Objectives"),
			).toBeNull();
			expect(
				screen.queryByText(/^(Tu reputación|Your reputation)$/),
			).toBeNull();
			await user.click(
				screen.getByRole("button", {
					name: locale === "es-ES" ? "Volver" : "Back",
				}),
			);
			expect(await strip()).toBeTruthy();
		},
	);

	test("in the user's club it is the user, with their own trajectory", async () => {
		saved();
		const { router, user } = await openCareer(careers);
		await goTo(router, "forge");
		const box = await strip();
		expect(within(box).getByText("Tú")).toBeTruthy();
		expect(term(box, "En el club desde")).toBe("2026");
		expect(within(box).queryByText(/^Ficha aunque/)).toBeNull();
		await user.click(
			within(box).getByRole("button", { name: "Ver trayectoria" }),
		);
		await screen.findByRole("heading", { level: 1, name: "Tu trayectoria" });
		expect(
			screen.getByRole("columnheader", { name: "Objetivos" }),
		).toBeTruthy();
	});

	test("a club without one says so, and that it waits for the user's answer", async () => {
		saved((state) => {
			withManager("shoal", { team: null }, state);
			state.offers = [offerOf("shoal")];
		});
		const { router } = await openCareer(careers);
		await goTo(router, "shoal");
		const box = await strip();
		expect(within(box).getByText("Sin manager")).toBeTruthy();
		expect(
			within(box).getByText("Espera tu respuesta a su oferta."),
		).toBeTruthy();
		expect(within(box).queryByRole("button")).toBeNull();
	});

	test.each(["waits", "fails"] as const)(
		"a vacant club claims nothing while the query of the offers %s",
		async (how) => {
			saved((state) => {
				withManager("shoal", { team: null }, state);
				state.offers = [offerOf("shoal")];
			});
			let answer = () => {};
			const held = new Promise<void>((resolve) => {
				answer = resolve;
			});
			const { router } = await openCareer({
				...careers,
				apis() {
					const apis = careers.apis();
					const { query } = apis.core;
					apis.core.query = vi.fn(async (asked) => {
						if (asked.kind !== "career.offers") return query(asked);
						if (how === "fails")
							return {
								ok: false,
								error: { code: "internal-error" },
							} as never;
						await held;
						return query(asked);
					});
					return apis;
				},
			});
			await goTo(router, "shoal");
			const box = await strip();
			expect(within(box).getByText("Sin manager")).toBeTruthy();
			expect(within(box).queryByText("El club busca uno.")).toBeNull();
			if (how === "fails") return;
			answer();
			expect(
				await within(box).findByText("Espera tu respuesta a su oferta."),
			).toBeTruthy();
		},
	);

	test("a career from before the managers has them on opening (#1758)", async () => {
		saved((state) => {
			delete state.managers;
		});
		const { router } = await openCareer(careers);
		await goTo(router, "shoal");
		expect(term(await strip(), "En el club desde")).toBe("2026");
	});

	test("a season outside a career has no managers", async () => {
		saved();
		const { router } = await openCareer(careers);
		await router.navigate({
			to: "/sandbox/equipo/$team",
			params: { team: "forge" },
		});
		await screen.findByRole("heading", { level: 1, name: "Forge" });
		expect(screen.queryByRole("region", { name: "Manager" })).toBeNull();
	});
});

describe("V3: the managers' news on Inicio", () => {
	test("nothing to tell shows nothing", async () => {
		saved();
		await openCareer(careers);
		expect(screen.queryByRole("list", { name: "Avisos" })).toBeNull();
	});

	test("leaving a club tells who took it, and leads to their page", async () => {
		saved((state) => {
			state.offers = [offerOf("shoal")];
		});
		const { user, sidebar } = await openCareer(careers);
		await user.click(await openMessage(user));
		await user.click(
			await screen.findByRole("button", { name: /^Aceptar la/ }),
		);
		await user.click(screen.getByRole("button", { name: "Aceptar oferta" }));
		await user.click(await screen.findByRole("button", { name: "Cerrar" }));
		await user.click(sidebar.getByRole("button", { name: "Inicio" }));

		const news = within(await screen.findByRole("list", { name: "Avisos" }));
		const [row] = news.getAllByRole("button");
		expect(news.getAllByRole("button")).toHaveLength(1);
		expect(row?.textContent).toMatch(
			/^\w+ es el nuevo manager de Forge ?Tu antiguo club/,
		);
		const nick = row?.textContent?.split(" ")[0] as string;
		await user.click(row as HTMLElement);
		await screen.findByRole("heading", { level: 1, name: "Forge" });
		expect(within(await strip()).getByText(nick)).toBeTruthy();
	});

	test.each([
		[
			"es-ES",
			[
				/Lyrak es el nuevo manager de Shoal ?Sustituye a Vexel$/,
				/Breakwater ha despedido a su manager, Orrin$/,
			],
		],
		[
			"en-US",
			[
				/Lyrak is the new manager of Shoal ?Replaces Vexel$/,
				/Breakwater has sacked its manager, Orrin$/,
			],
		],
	] as const)(
		"two clubs on one day go in one notice (%s)",
		async (locale, texts) => {
			const id = saved((state) => {
				withManager("shoal", { nick: "Vexel" }, state);
				withManager("breakwater", { nick: "Orrin" }, state);
				withManager("sunspoke", { nick: "Lyrak" }, state);
			});
			careers.tellManagers(id, [
				{ kind: "left", team: "breakwater", from: "breakwater" },
				{ kind: "left", team: "shoal", from: "shoal" },
				{ kind: "hired", team: "shoal", from: "sunspoke" },
			]);
			await openCareer(careers, locale);
			const list = await screen.findByRole("list", {
				name: locale === "es-ES" ? "Avisos" : "Alerts",
			});
			await waitFor(() =>
				expect(within(list).getAllByRole("button")).toHaveLength(2),
			);
			expect(screen.getAllByRole("status")).toHaveLength(1);
			within(list)
				.getAllByRole("button")
				.forEach((row, index) => {
					expect(row.textContent).toMatch(texts[index] as RegExp);
					expect(row.textContent).not.toMatch(/antiguo|former/i);
				});
		},
	);
});
