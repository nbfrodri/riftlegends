import type { CareerTeamRanking } from "@rift-legends/contracts";
import { createI18n } from "@rift-legends/i18n";
import { TooltipProvider } from "@rift-legends/ui-kit/components/tooltip";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import {
	placeAxis,
	rankingTimeline,
} from "../src/renderer/competition/team/ranking-timeline";
import { TeamRankingView } from "../src/renderer/competition/team/team-ranking";
import { fakeAssets } from "./fake-assets";

// Plan 51, U4: the club's place week by week, with 1 at the top and the
// seasons apart, and its last series with what each one was worth.

afterEach(cleanup);

type Weeks = CareerTeamRanking["weeks"];
const season = (year: number, places: readonly number[], first = 1): Weeks =>
	places.map((place, i) => ({
		year,
		week: first + i,
		place,
		points: 1600 - place,
	}));

const win: CareerTeamRanking["series"][number] = {
	year: 2026,
	week: 6,
	opponent: "T1",
	competition: "worlds",
	stage: "knockout",
	score: [3, 1],
	before: 1500,
	expected: 3599,
	k: 40,
	m: 15_000,
	change: { direction: "up", value: 38 },
};

async function view(
	ranking: Partial<CareerTeamRanking>,
	locale: "es-ES" | "en-US" = "es-ES",
) {
	return (
		<I18nextProvider i18n={await createI18n(locale)}>
			<AssetsProvider api={fakeAssets().api}>
				<TooltipProvider>
					<TeamRankingView
						ranking={{
							team: "forge",
							weeks: season(2026, [8, 5]),
							series: [],
							...ranking,
						}}
						teamName={(id) => id}
						where={({ competition, stage }) => `${competition}, ${stage}`}
						size={{ width: 600, height: 300 }}
					/>
				</TooltipProvider>
			</AssetsProvider>
		</I18nextProvider>
	);
}
const show = async (...args: Parameters<typeof view>) =>
	render(await view(...args));
const term = (label: string) =>
	screen.getByText(label, { selector: "dt" }).nextElementSibling;
/** What the chart draws: one stroke per season. */
const strokes = (container: HTMLElement) =>
	[...container.querySelectorAll("path.recharts-line-curve")]
		.flatMap((path) => (path.getAttribute("d") ?? "").split(/(?=M)/))
		.filter(Boolean);

describe("timeline", () => {
	test("numbers the weeks without a hole for the break and splits the seasons", () => {
		const { rows, seasons } = rankingTimeline([
			...season(2026, [3, 4], 40),
			...season(2027, [2], 1),
		]);
		expect(rows.map(({ slot }) => slot)).toEqual([0, 1, 2]);
		expect(seasons).toEqual([
			{ year: 2026, first: 0, last: 1 },
			{ year: 2027, first: 2, last: 2 },
		]);
	});

	test.each([
		[1, [1, 5, 10]],
		[10, [1, 5, 10]],
		[11, [1, 5, 10, 15]],
		[58, [1, 10, 20, 30, 40, 50, 60]],
		[180, [1, 50, 100, 150, 200]],
	])(
		"the axis to place %i starts at 1 and ends on a round place",
		(worst, ticks) => {
			expect(placeAxis(worst)).toEqual(ticks);
		},
	);
});

describe("chart (U4)", () => {
	test("puts the first place at the top", async () => {
		const { container } = await show({ weeks: season(2026, [10, 1]) });
		const y = (label: string) =>
			Number(
				[...container.querySelectorAll(".recharts-yAxis-tick-labels text")]
					.find((tick) => tick.textContent === label)
					?.getAttribute("y"),
			);
		expect(y("1")).toBeLessThan(y("5"));
		expect(y("5")).toBeLessThan(y("10"));
	});

	test("draws one line per season, with its year and a separator between them", async () => {
		const { container } = await show({
			weeks: [
				...season(2026, [8, 5, 6]),
				...season(2027, [4, 40, 2]),
				...season(2028, [1, 2, 3]),
			],
		});
		expect(strokes(container)).toHaveLength(3);
		for (const stroke of strokes(container))
			expect(stroke.match(/[ML]/g)).toEqual(["M", "L", "L"]);
		expect(container.querySelectorAll(".recharts-reference-line")).toHaveLength(
			2,
		);
		const years = [
			...container.querySelectorAll(".recharts-xAxis-tick-labels text"),
		].map((tick) => tick.textContent);
		expect(years).toEqual(["2026", "2027", "2028"]);
	});

	test("a single season has no separator and names its months", async () => {
		const { container } = await show({ weeks: season(2026, [8, 5, 6, 6, 7]) });
		expect(strokes(container)).toHaveLength(1);
		expect(container.querySelector(".recharts-reference-line")).toBeNull();
		expect(
			[...container.querySelectorAll(".recharts-xAxis-tick-labels text")].map(
				(tick) => tick.textContent,
			),
		).toEqual(["ene", "feb"]);
	});

	test("a single week is a visible point", async () => {
		const { container } = await show({ weeks: season(2026, [8]) });
		expect(container.querySelectorAll('[data-slot="week-dot"]')).toHaveLength(
			1,
		);
		expect(term("Puesto")?.textContent).toBe("8");
	});

	test("the arrow keys move week by week and say the week, place and points", async () => {
		await show({
			weeks: [...season(2026, [8, 5], 5), ...season(2027, [3], 1)],
		});
		const chart = screen.getByRole("application", {
			name: "Puesto por semana",
		});
		expect(chart.getAttribute("tabindex")).toBe("0");
		fireEvent.focus(chart);
		const readout = () => screen.getByRole("status").textContent;
		expect(readout()).toBe("Puesto 81592 puntos2–8 de febrero de 2026");
		fireEvent.keyDown(chart, { key: "ArrowRight" });
		expect(await screen.findByText("Puesto 5")).toBeTruthy();
		// Straight into the next season: no blank step between them.
		fireEvent.keyDown(chart, { key: "ArrowRight" });
		expect(await screen.findByText("Puesto 3")).toBeTruthy();
		expect(readout()).toContain("4–10 de enero de 2027");
		fireEvent.keyDown(chart, { key: "ArrowLeft" });
		expect(await screen.findByText("Puesto 5")).toBeTruthy();
	});

	test("nothing moves on its own, whatever the motion setting", async () => {
		const next = season(2026, [1, 9, 4]);
		const { container, rerender } = await show({ weeks: next });
		const settled = strokes(container);
		expect(settled).toHaveLength(1);
		rerender(await view({ weeks: season(2026, [8, 5, 6]) }));
		expect(strokes(container)).toHaveLength(1);
		expect(strokes(container)).not.toEqual(settled);
		// New weeks are in place at once, with no step in between.
		rerender(await view({ weeks: next }));
		expect(strokes(container)).toEqual(settled);
		fireEvent.focus(screen.getByRole("application"));
		expect(
			container.querySelector<HTMLElement>(".recharts-tooltip-wrapper")?.style
				.transition,
		).toBe("");
	});

	test("a table gives every week without the chart, newest first", async () => {
		await show(
			{ weeks: [...season(2026, [8, 5], 5), ...season(2027, [3], 1)] },
			"en-US",
		);
		const table = screen.getByRole("table", { name: "Place by week" });
		expect(
			within(table)
				.getAllByRole("row")
				.map((row) =>
					[...row.children]
						.map((cell) => cell.textContent?.replace(/\s/g, " "))
						.join("|"),
				),
		).toEqual([
			"Week|Place|Points",
			"January 4 – 10, 2027|3|1597",
			"February 9 – 15, 2026|5|1595",
			"February 2 – 8, 2026|8|1592",
		]);
	});
});

describe("summary", () => {
	test("shows the place with its arrow, the points and the best place", async () => {
		await show({ weeks: season(2026, [8, 2, 5]) });
		expect(term("Puesto")?.textContent).toBe("53");
		expect(
			screen.getByLabelText("Baja 3 puestos, del 2.º al 5.º"),
		).toBeTruthy();
		expect(term("Puntos")?.textContent).toBe("1595");
		expect(term("Mejor")?.textContent).toBe("2");
	});

	test("before the first closed week there is a place but no chart", async () => {
		const { container } = await show({
			weeks: [{ year: 2026, week: null, place: 12, points: 1480 }],
		});
		expect(term("Puesto")?.textContent).toBe("12");
		expect(container.querySelector("svg.recharts-surface")).toBeNull();
		expect(screen.queryByRole("table")).toBeNull();
		expect(
			screen.getByText(
				"La gráfica empieza cuando se cierre la primera semana con series",
			),
		).toBeTruthy();
		expect(screen.queryByRole("list", { name: "Últimas series" })).toBeNull();
	});
});

describe("last series", () => {
	test("each one says its result, where, its points and why", async () => {
		await show({ series: [win] });
		const [entry] = within(
			screen.getByRole("list", { name: "Últimas series" }),
		).getAllByRole("listitem");
		const row = within(entry as HTMLElement);
		expect(row.getByText("Victoria 3 a 1 contra T1")).toBeTruthy();
		expect(row.getByText("worlds, knockout")).toBeTruthy();
		expect(row.getByLabelText("Gana 38 puntos")).toBeTruthy();
		expect(row.getByText("Opciones").nextSibling?.textContent).toMatch(
			/^36\s%$/,
		);
		expect(row.getByText("Peso de fase").nextSibling?.textContent).toBe("40");
		expect(row.getByText("Marcador").nextSibling?.textContent).toBe("×1,5");
	});

	test.each([
		["es-ES", "Sin series en semanas cerradas"],
		["en-US", "No series in closed weeks"],
	] as const)(
		"a club without any says so beside its chart (%s)",
		async (locale, text) => {
			const { container } = await show({ series: [] }, locale);
			expect(screen.getByText(text)).toBeTruthy();
			expect(strokes(container)).toHaveLength(1);
			expect(screen.queryByRole("list")).toBeNull();
		},
	);

	test("a series of an earlier season carries its year", async () => {
		await show({
			weeks: season(2027, [4]),
			series: [{ ...win, year: 2027, week: 1 }, win],
		});
		expect(screen.getByText("4–10 ene")).toBeTruthy();
		expect(screen.getByText("9–15 feb 2026")).toBeTruthy();
	});

	test("a loss and a series worth nothing, in English", async () => {
		await show(
			{
				series: [
					{ ...win, score: [0, 2], change: { direction: "down", value: 1 } },
					{ ...win, change: { direction: "same", value: 0 } },
				],
			},
			"en-US",
		);
		expect(screen.getByText("Lost 0 to 2 against T1")).toBeTruthy();
		expect(screen.getByLabelText("Loses 1 point")).toBeTruthy();
		expect(screen.getByLabelText("No points change")).toBeTruthy();
	});
});
