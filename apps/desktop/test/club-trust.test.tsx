import type { CareerBoard } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { ClubTrust } from "../src/renderer/careers/club-trust";
import { careersCore, type SavedState } from "./careers-core";
import { openCareer, openMessage } from "./open-career";
import { renderInLocale } from "./render-in-locale";
import { withView } from "./with-view";

// Plan 52, part A (#2045): the board's trust in the strip of a club's manager
// and in the offers, in words, and what it hangs on in the tooltip.

afterEach(cleanup);
beforeEach(() => localStorage.clear());

const careers = careersCore();

const step = (season: number, trust: number, ...met: boolean[]) => ({
	season,
	objectives: ["rift-league/winter", "rift-league/spring", "qualify"]
		.slice(0, met.length)
		.map((id, n) => ({ id, met: met[n] === true, moved: 0 })),
	delta: 0,
	trust,
});
const board = (change: Partial<CareerBoard>): CareerBoard => ({
	trust: 10_000,
	steps: [],
	protected: false,
	inDanger: false,
	nextMissSacks: false,
	...change,
});
const inDanger = board({
	trust: 3668,
	steps: [step(2025, 3668, true, false, false)],
	inDanger: true,
});

/** Opens a career in which the board of Shoal is `shoal`. */
async function open(
	shoal: CareerBoard | undefined,
	locale = "es-ES",
	change: (state: SavedState) => void = () => {},
) {
	const [id] = careers.create({ name: "Forge 2026", league: 4 });
	careers.edit(id as string, change);
	return openCareer(
		{
			...careers,
			apis() {
				const apis = careers.apis();
				withView(apis, "career.manager", (view, params) => {
					if (!view || !("team" in params) || params.team !== "shoal")
						return view;
					const { board: _, ...rest } = view;
					return { ...rest, ...(shoal && { board: shoal }) };
				});
				withView(apis, "career.offers", (offers) =>
					offers.map((offer) =>
						shoal && !offer.managerSacked ? { ...offer, board: shoal } : offer,
					),
				);
				return apis;
			},
		},
		locale,
	);
}

async function strip(
	{ router }: Awaited<ReturnType<typeof open>>,
	team = "shoal",
) {
	await router.navigate({ to: "/carrera/equipo/$team", params: { team } });
	return within(await screen.findByRole("region", { name: "Manager" }));
}

describe("the trust of a board", () => {
	const show = (shown: CareerBoard, locale = "es-ES", mine = false) =>
		renderInLocale(<ClubTrust board={shown} mine={mine} />, locale);

	test.each([
		[
			"es-ES",
			"Confianza baja",
			"En peligro",
			"Confianza baja, 37 %. En peligro. Otra temporada con más de la mitad de los objetivos sin cumplir supone el despido. Un fallo por poco cuenta la mitad. Liga Rift Winter Split 2025: Cumplido. Liga Rift Spring Split 2025: No cumplido. Plaza internacional 2025: No cumplido.",
		],
		[
			"en-US",
			"Low trust",
			"In danger",
			"Low trust, 37%. In danger. Another season with more than half of the objectives missed means the sack. A near miss counts half. Rift League Winter Split 2025: Met. Rift League Spring Split 2025: Missed. International place 2025: Missed.",
		],
	])(
		"says who is in danger, and why to the keyboard and the reader (%s)",
		async (locale, word, danger, spoken) => {
			await show(inDanger, locale);
			expect(screen.getByText(word)).toBeTruthy();
			expect(screen.getByText(danger)).toBeTruthy();
			const trust = screen.getByRole("img", { name: spoken });
			await userEvent.setup().tab();
			expect(document.activeElement).toBe(trust);
			const tooltip = within(await screen.findByRole("tooltip"));
			expect(tooltip.getByText("2025")).toBeTruthy();
			expect(tooltip.getAllByText(/Split$/)).toHaveLength(2);
		},
	);

	test.each([
		["es-ES", false, "Si falla el próximo objetivo, lo puede despedir."],
		["es-ES", true, "Si fallas el próximo objetivo, te puede despedir."],
		["en-US", false, "If they miss the next objective, they may be sacked."],
		["en-US", true, "If you miss the next objective, you may be sacked."],
	])(
		"says when the next miss sacks, not another season (%s, own %s)",
		async (locale, mine, why) => {
			await show({ ...inDanger, nextMissSacks: true }, locale, mine);
			const spoken = screen.getByRole("img").getAttribute("aria-label");
			expect(spoken).toContain(why);
			expect(spoken).not.toMatch(/Otra temporada|Another season/);
		},
	);

	test.each([
		["es-ES", "Duda de ti, pero"],
		["en-US", "It has doubts about you, but"],
	])("speaks to the user of their own low trust (%s)", async (locale, why) => {
		await show(board({ trust: 4668 }), locale, true);
		expect(screen.getByRole("img").getAttribute("aria-label")).toContain(why);
	});

	test("a calm board says its trust alone", async () => {
		await show(board({ steps: [step(2025, 10_000, true, true)] }));
		expect(screen.getByText("Confianza alta")).toBeTruthy();
		expect(screen.queryByText("En peligro")).toBeNull();
		expect(screen.queryByText("Primer año")).toBeNull();
	});

	test.each([
		["es-ES", "No cumplido, A un puesto", "A un puesto"],
		["en-US", "Missed, One place short", "One place short"],
	])("says which miss was near (%s)", async (locale, spoken, seen) => {
		const { objectives, ...closed } = step(2025, 9000, true, false);
		await show(
			board({
				steps: [
					{
						...closed,
						objectives: objectives.map((own) =>
							own.met ? own : { ...own, grade: "onePlace" },
						),
					},
				],
			}),
			locale,
		);
		const trust = screen.getByRole("img");
		expect(trust.getAttribute("aria-label")).toContain(spoken);
		await userEvent.setup().tab();
		const tooltip = within(await screen.findByRole("tooltip"));
		expect(tooltip.getByText(seen)).toBeTruthy();
	});

	test("a low trust with the year on track is not in danger", async () => {
		await show(board({ trust: 4668 }));
		expect(screen.getByText("Confianza baja")).toBeTruthy();
		expect(screen.queryByText("En peligro")).toBeNull();
		expect(
			screen.getByRole("img", { name: /aún no supone el despido/ }),
		).toBeTruthy();
	});
});

describe("the strip of a club's manager", () => {
	test("says when its board has them in danger", async () => {
		const box = await strip(await open(inDanger));
		expect(box.getByText("Directiva")).toBeTruthy();
		expect(box.getByText("En peligro")).toBeTruthy();
	});

	test("a newcomer is safe this year, as the core says of a new career", async () => {
		const app = await open(undefined);
		const none = await strip(app);
		expect(none.queryByText("Directiva")).toBeNull();
		const own = await strip(app, "forge");
		expect(own.getByText("Primer año")).toBeTruthy();
		expect(
			own.getByRole("img", { name: /Primer año: no pueden despedirte/ }),
		).toBeTruthy();
		const other = await strip(app, "breakwater");
		expect(
			other.getByRole("img", {
				name: /Recién llegado: la directiva no lo despide este año/,
			}),
		).toBeTruthy();
	});
});

describe("the offers", () => {
	const offer = (team: string) => ({
		offerId: `offer-2026-0-${team}`,
		team,
		expires: 30,
		kind: "preseason" as const,
	});

	test.each([
		[
			"es-ES",
			"Su manager actual",
			"En peligro",
			/confía del todo en ti al llegar/,
		],
		[
			"en-US",
			"Its current manager",
			"In danger",
			/trusts you fully on arrival/,
		],
	] as const)(
		"say how its manager stands, and that you start afresh (%s)",
		async (locale, column, danger, fresh) => {
			const { user } = await open(inDanger, locale, (state) => {
				state.offers = [offer("shoal")];
			});
			await user.click(await openMessage(user));
			const dialog = within(await screen.findByRole("dialog"));
			expect(dialog.getByRole("columnheader", { name: column })).toBeTruthy();
			expect(dialog.getByText(danger)).toBeTruthy();
			await user.click(
				dialog.getByRole("button", { name: /^(Aceptar la|Accept the)/ }),
			);
			expect(await screen.findByText(fresh)).toBeTruthy();
		},
	);

	test("say that the club sacked its manager", async () => {
		const [id] = careers.create({ name: "Forge 2026", league: 4 });
		careers.edit(id as string, (state) => {
			state.offers = [offer("shoal")];
		});
		const apis = careers.apis;
		const { user } = await openCareer({
			...careers,
			apis() {
				const vacant = apis();
				withView(vacant, "career.offers", (offers) =>
					offers.map(({ board: _, ...rest }) => ({
						...rest,
						managerSacked: true as const,
					})),
				);
				return vacant;
			},
		});
		await user.click(await openMessage(user));
		const dialog = within(await screen.findByRole("dialog"));
		expect(dialog.getByText("Despidió a su manager")).toBeTruthy();
	});
});
