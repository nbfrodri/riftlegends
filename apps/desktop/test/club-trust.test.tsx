import type { CareerBoard } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { careersCore, type SavedState } from "./careers-core";
import { openCareer } from "./open-career";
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
		.map((id, n) => ({ id, met: met[n] === true })),
	delta: 0,
	trust,
});
const board = (change: Partial<CareerBoard>): CareerBoard => ({
	trust: 10_000,
	steps: [],
	protected: false,
	inDanger: false,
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

describe("the strip of a club's manager", () => {
	test.each([
		[
			"es-ES",
			"Directiva",
			"Confianza baja",
			"En peligro",
			"Confianza baja, 37 %. En peligro. Otra temporada con más de la mitad de los objetivos sin cumplir supone el despido. Liga Rift Winter Split 2025: Cumplido. Liga Rift Spring Split 2025: No cumplido. Plaza internacional 2025: No cumplido.",
		],
		[
			"en-US",
			"Board",
			"Low trust",
			"In danger",
			"Low trust, 37%. In danger. Another season with more than half of the objectives missed means the sack. Rift League Winter Split 2025: Met. Rift League Spring Split 2025: Missed. International place 2025: Missed.",
		],
	])(
		"says who is in danger, and why to the keyboard and the reader (%s)",
		async (locale, label, word, danger, spoken) => {
			const app = await open(inDanger, locale);
			const box = await strip(app);
			expect(box.getByText(label)).toBeTruthy();
			expect(box.getByText(word)).toBeTruthy();
			expect(box.getByText(danger)).toBeTruthy();
			const trust = box.getByRole("img", { name: spoken });
			expect(trust.tabIndex).toBe(0);
			for (let n = 0; n < 40 && document.activeElement !== trust; n++)
				await app.user.tab();
			expect(document.activeElement).toBe(trust);
			const tooltip = within(await screen.findByRole("tooltip"));
			expect(tooltip.getAllByText(/ 2025$/)).toHaveLength(3);
		},
	);

	test("a calm board says its trust alone", async () => {
		const calm = board({ steps: [step(2025, 10_000, true, true)] });
		const box = await strip(await open(calm));
		expect(box.getByText("Confianza alta")).toBeTruthy();
		expect(box.queryByText("En peligro")).toBeNull();
		expect(box.queryByText("Primer año")).toBeNull();
	});

	test("a low trust with the year on track is not in danger", async () => {
		const box = await strip(await open(board({ trust: 4668 })));
		expect(box.getByText("Confianza baja")).toBeTruthy();
		expect(box.queryByText("En peligro")).toBeNull();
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
			"Ver ofertas",
			"Su manager actual",
			"En peligro",
			/confía del todo en ti al llegar/,
		],
		[
			"en-US",
			"See offers",
			"Its current manager",
			"In danger",
			/trusts you fully on arrival/,
		],
	] as const)(
		"say how its manager stands, and that you start afresh (%s)",
		async (locale, see, column, danger, fresh) => {
			const { user } = await open(inDanger, locale, (state) => {
				state.offers = [offer("shoal")];
			});
			await user.click(await screen.findByRole("button", { name: see }));
			const dialog = within(await screen.findByRole("dialog"));
			expect(dialog.getByRole("columnheader", { name: column })).toBeTruthy();
			expect(dialog.getByText(danger)).toBeTruthy();
			await user.click(
				dialog.getByRole("button", { name: /^(Aceptar la|Accept the)/ }),
			);
			expect(await screen.findByText(fresh)).toBeTruthy();
		},
	);
});
