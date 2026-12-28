import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	Calendar,
	type CalendarPlace,
} from "../src/renderer/competition/calendar/calendar";
import type { ScheduleSlot } from "../src/renderer/competition/schedule-view";
import { renderInLocale } from "./render-in-locale";

// #593: the calendar of the season in three views, day, week and month. Day 0
// is the 1st of January 2026 (a Thursday); day 40 is Tuesday 10 February.

afterEach(cleanup);

const slot = (over: Partial<ScheduleSlot>): ScheduleSlot => ({
	id: "x",
	competition: "lck",
	stage: "rounds-1-2",
	day: 40,
	teams: ["t1", "geng"],
	bestOf: 3,
	status: "ready",
	round: { kind: "matchday", n: 4 },
	order: { index: 1, count: 1 },
	...over,
});

const slots: ScheduleSlot[] = [
	slot({
		id: "played",
		day: 39,
		status: "played",
		winner: "geng",
		score: [1, 2],
	}),
	slot({
		id: "today",
		day: 40,
		teams: ["t1", "hle"],
		order: { index: 1, count: 2 },
	}),
	slot({
		id: "msi",
		day: 40,
		competition: "msi",
		stage: "bracket",
		teams: ["t1", "geng"],
		bestOf: 5,
		round: { kind: "semifinal", index: 1 },
		order: { index: 2, count: 4 },
	}),
	slot({ id: "lec", day: 40, competition: "lec", teams: ["g2", "fnc"] }),
	slot({ id: "later", day: 44, teams: ["hle", "geng"] }),
	// A busy day with two leagues: five LPL series and three LEC ones.
	...[0, 1, 2, 3, 4, 5, 6, 7].map((index) =>
		slot({
			id: `busy-day-${index}`,
			day: 47,
			competition: index < 5 ? "lpl" : "lec",
			teams: ["t1", "geng"],
			order: { index: (index % 5) + 1, count: index < 5 ? 5 : 3 },
		}),
	),
	...["a", "b", "c", "d"].map((id, index) =>
		slot({
			id: `busy-${id}`,
			day: 50,
			teams: ["t1", "geng"],
			order: { index: index + 1, count: 4 },
		}),
	),
	slot({ id: "pending", day: 52, teams: [null, "geng"], status: "pending" }),
];

const teams: Record<string, { name: string; short?: string }> = {
	t1: { name: "T1" },
	geng: { name: "Gen.G", short: "GEN" },
	hle: { name: "Hanwha Life Esports", short: "HLE" },
	g2: { name: "G2 Esports", short: "G2" },
	fnc: { name: "Fnatic", short: "FNC" },
};

function Harness({
	mode,
	day,
	onOpen = () => {},
	today = 40,
	showCompetition = true,
	mine = null,
}: CalendarPlace & {
	onOpen?: (slot: ScheduleSlot) => void;
	mine?: string | null;
	today?: number | null;
	showCompetition?: boolean;
}) {
	const [place, setPlace] = useState<CalendarPlace>({ mode, day });
	return (
		<Calendar
			slots={slots}
			year={2026}
			today={today}
			place={place}
			onPlace={setPlace}
			showCompetition={showCompetition}
			mine={mine}
			team={(id) => teams[id] ?? { name: id }}
			competition={(id) => id.toUpperCase()}
			stage={(slot) =>
				slot.stage === "rounds-1-2"
					? { split: "Winter Split", stage: "Rounds 1-2" }
					: { stage: slot.stage === "bracket" ? "Playoffs" : slot.stage }
			}
			origin={(_slot, index, short) =>
				index === 0 ? (short ? "Ganador SF1" : "Ganador de Semifinal 1") : ""
			}
			onOpen={onOpen}
		/>
	);
}

async function show(props: Parameters<typeof Harness>[0], locale?: string) {
	await renderInLocale(<Harness {...props} />, locale);
	return userEvent.setup();
}

const grid = () => screen.getByRole("grid");
const cell = (day: number) =>
	grid().querySelector<HTMLElement>(`[role="gridcell"][data-day="${day}"]`);
const title = () => screen.getByRole("heading", { level: 2 });

describe("week view", () => {
	it("shows the seven days of today's week with today marked", async () => {
		await show({ mode: "week" });
		expect(title().textContent).toMatch(/^February 9\s?–\s?15, 2026$/);
		expect(
			within(grid())
				.getAllByRole("columnheader")
				.map((header) => header.textContent),
		).toEqual([
			"Mon 9",
			"Tue 10",
			"Wed 11",
			"Thu 12",
			"Fri 13",
			"Sat 14",
			"Sun 15",
		]);
		const today = cell(40) as HTMLElement;
		expect(today.getAttribute("aria-current")).toBe("date");
		expect(within(today).getByText("Today")).toBeTruthy();
		// Short names, the format before the series is played, and the competition.
		expect(within(today).getAllByText("HLE").length).toBe(1);
		expect(within(today).getAllByText("Bo3").length).toBe(2);
		expect(within(today).getByText("LEC")).toBeTruthy();
		expect(today.getAttribute("aria-label")).toBe(
			"Tuesday, February 10, 3 series",
		);
		expect(document.body.textContent).not.toContain("·");
	});

	it("moves a week back and forth and comes back to today", async () => {
		const user = await show({ mode: "week" });
		await user.click(screen.getByRole("button", { name: "Next" }));
		expect(title().textContent).toMatch(/^February 16\s?–\s?22, 2026$/);
		expect(cell(40)).toBeNull();
		expect(within(cell(50) as HTMLElement).getAllByText("GEN").length).toBe(4);
		await user.click(screen.getByRole("button", { name: "Previous" }));
		await user.click(screen.getByRole("button", { name: "Previous" }));
		expect(title().textContent).toMatch(/^February 2\s?–\s?8, 2026$/);
		await user.click(screen.getByRole("button", { name: "Today" }));
		expect(title().textContent).toMatch(/^February 9\s?–\s?15, 2026$/);
	});

	it("opens a played series with the winner in bold; others do not open", async () => {
		const open = vi.fn();
		const user = await show({ mode: "week", onOpen: open });
		const played = within(cell(39) as HTMLElement).getByRole("button", {
			name: "Open series, LCK, Winter Split, Rounds 1-2, matchday 4, Bo3, series 1 of 1: T1 1 to 2 Gen.G",
		});
		// One line per series, mirrored: the winner in bold, the loser dimmed.
		expect(within(played).getByText("GEN").tagName).toBe("STRONG");
		expect(within(played).getByText("T1").className).toContain("text-muted");
		await user.click(played);
		expect(open).toHaveBeenCalledWith(
			expect.objectContaining({ id: "played" }),
		);
		expect(within(cell(40) as HTMLElement).queryByRole("button")).toBeNull();
	});

	it("is one tab stop: arrows move the day and cross into the next week", async () => {
		const user = await show({ mode: "week" });
		const stops = grid().querySelectorAll('[role="gridcell"][tabindex="0"]');
		expect([...stops].map((stop) => stop.getAttribute("data-day"))).toEqual([
			"40",
		]);
		(cell(40) as HTMLElement).focus();
		await user.keyboard("{ArrowRight}");
		expect(document.activeElement).toBe(cell(41));
		await user.keyboard("{End}{ArrowRight}");
		expect(title().textContent).toMatch(/^February 16\s?–\s?22, 2026$/);
		expect(document.activeElement).toBe(cell(46));
		await user.keyboard("{ArrowUp}");
		expect(document.activeElement).toBe(cell(39));
		// Enter opens the day.
		await user.keyboard("{Enter}");
		expect(title().textContent).toBe("Monday, February 9, 2026");
		expect(
			(screen.getByRole("radio", { name: "Day" }) as HTMLInputElement).checked,
		).toBe(true);
	});
});

describe("month view", () => {
	it("lays out the weeks of the month and sends the busy days to the day view", async () => {
		const user = await show({ mode: "month" });
		expect(title().textContent).toBe("February 2026");
		const rows = within(grid()).getAllByRole("row");
		// A header row and the five weeks from 26 January to 1 March.
		expect(rows.length).toBe(6);
		expect(cell(25)?.getAttribute("aria-label")).toBe(
			"Monday, January 26, no series",
		);
		const busy = cell(50) as HTMLElement;
		expect(within(busy).getAllByText("GEN").length).toBe(2);
		await user.click(within(busy).getByRole("button", { name: "2 more" }));
		expect(title().textContent).toBe("Friday, February 20, 2026");
		expect(screen.getAllByRole("listitem").length).toBe(4);
	});

	it("moves a month at a time and stops at the edges of the season year", async () => {
		const user = await show({ mode: "month" });
		await user.click(screen.getByRole("button", { name: "Previous" }));
		expect(title().textContent).toBe("January 2026");
		expect(
			screen.getByRole("button", { name: "Previous" }).hasAttribute("disabled"),
		).toBe(true);
		// Days of the previous year are not in the season.
		expect(cell(-3)?.getAttribute("aria-disabled")).toBe("true");
		await user.click(screen.getByRole("button", { name: "Today" }));
		expect(title().textContent).toBe("February 2026");
	});
});

// #1499: the user's team on the left of its series, with its score first.
describe("the user's series", () => {
	it("puts the user's team on the left, in the week and the day", async () => {
		await show({ mode: "week", mine: "geng" });
		const week = within(cell(39) as HTMLElement).getByRole("button", {
			name: "Open series, LCK, Winter Split, Rounds 1-2, matchday 4, Bo3, series 1 of 1: Gen.G 2 to 1 T1",
		});
		expect(week.textContent).toMatch(/GEN.*2 – 1.*T1/);
		cleanup();
		await show({ mode: "day", day: 39, mine: "geng" });
		const day = screen.getByRole("button", { name: /: Gen\.G 2 to 1 T1$/ });
		expect(day.textContent).toMatch(/Gen\.G.*2 – 1.*T1/);
	});

	it("keeps the series order when the user does not play it", async () => {
		await show({ mode: "day", day: 39, mine: "hle" });
		const day = screen.getByRole("button", { name: /: T1 1 to 2 Gen\.G$/ });
		expect(day.textContent).toMatch(/T1.*1 – 2.*Gen\.G/);
	});
});

describe("day view", () => {
	it("lists the series of the day with competition, stage and teams", async () => {
		const open = vi.fn();
		const user = await show({ mode: "day", day: 39, onOpen: open });
		expect(title().textContent).toBe("Monday, February 9, 2026");
		const [played] = screen.getAllByRole("listitem");
		expect(within(played as HTMLElement).getByText("LCK")).toBeTruthy();
		expect(
			within(played as HTMLElement).getByText("Winter Split, Rounds 1-2"),
		).toBeTruthy();
		await user.click(
			screen.getByRole("button", {
				name: /^Open series, .*: T1 1 to 2 Gen.G$/,
			}),
		);
		expect(open).toHaveBeenCalledWith(
			expect.objectContaining({ id: "played" }),
		);
		await user.click(screen.getByRole("button", { name: "Next" }));
		expect(title().textContent).toBe("Tuesday, February 10, 2026");
		expect(screen.getAllByRole("listitem").length).toBe(3);
		await user.click(screen.getByRole("button", { name: "Next" }));
		expect(screen.getByText("No series this day.")).toBeTruthy();
	});

	it("is one tab stop: arrows move between the series and Enter opens a played one", async () => {
		const open = vi.fn();
		const user = await show({ mode: "day", day: 50, onOpen: open });
		const list = screen.getByRole("list", { name: /February 20/ });
		const rows = within(list)
			.getAllByRole("listitem")
			.map((item) => item.firstElementChild as HTMLElement);
		expect(rows.map((row) => row.tabIndex)).toEqual([0, -1, -1, -1]);
		rows[0]?.focus();
		await user.keyboard("{ArrowDown}{ArrowDown}");
		expect(document.activeElement).toBe(rows[2]);
		expect(rows[2]?.getAttribute("aria-label")).toBe(
			"LCK, Winter Split, Rounds 1-2, matchday 4, Bo3, series 3 of 4: T1 vs Gen.G",
		);
		await user.keyboard("{End}");
		expect(document.activeElement).toBe(rows[3]);
	});

	it("names where a pending team comes from, in Spanish", async () => {
		await show({ mode: "day", day: 52 }, "es-ES");
		expect(title().textContent).toBe("Domingo, 22 de febrero de 2026");
		expect(screen.getByText("Ganador de Semifinal 1")).toBeTruthy();
		expect(document.body.textContent).not.toContain("·");
	});

	it("follows today when nothing else is chosen, and the last day once the season is over", async () => {
		await show({ mode: "day" });
		expect(title().textContent).toBe("Tuesday, February 10, 2026");
		cleanup();
		await show({ mode: "day", today: null });
		expect(title().textContent).toBe("Sunday, February 22, 2026");
	});

	it("goes from the month of today on when the season opens before 1 January", async () => {
		// A Monday, 17 November 2025.
		const user = await show({ mode: "week", today: -45 });
		expect(title().textContent).toMatch(/^November 17\s?–\s?23, 2025$/);
		expect(cell(-45)?.getAttribute("aria-current")).toBe("date");
		await user.click(screen.getByRole("button", { name: "Next" }));
		expect(title().textContent).toMatch(/^November 24\s?–\s?30, 2025$/);
		await user.click(screen.getByRole("button", { name: "Today" }));
		expect(title().textContent).toMatch(/^November 17\s?–\s?23, 2025$/);
		(cell(-45) as HTMLElement).focus();
		await user.keyboard("{ArrowDown}");
		expect(document.activeElement).toBe(cell(-38));
		await user.click(screen.getByRole("radio", { name: "Month" }));
		expect(title().textContent).toBe("November 2025");
		expect(
			screen.getByRole("button", { name: "Previous" }).hasAttribute("disabled"),
		).toBe(true);
		expect(cell(-61)?.getAttribute("aria-disabled")).toBeNull();
		expect(cell(-62)?.getAttribute("aria-disabled")).toBe("true");
	});
});

// #679: every series says where it is played (competition, stage and round),
// its format and its place in the day of its competition. The week and the
// month group the series of a day by competition and stage: the group says it
// once and its series are only the teams.
describe("series detail", () => {
	const msiLabel =
		"MSI, Playoffs, semifinal 1, Bo5, series 2 of 4: T1 vs Gen.G";
	const group = (series: Element | null) =>
		series?.closest<HTMLElement>("[data-group]") as HTMLElement;
	const seriesIn = (day: number, id: string) =>
		(cell(day) as HTMLElement).querySelector(`[data-series="${id}"]`);

	it("in the week, each group says competition, stage, round and Bo once", async () => {
		await show({ mode: "week" });
		const msi = group(seriesIn(40, "msi"));
		expect(within(msi).getByRole("img", { name: "MSI" })).toBeTruthy();
		expect(within(msi).getByText("MSI")).toBeTruthy();
		expect(within(msi).getByText("Playoffs")).toBeTruthy();
		expect(within(msi).getByText("Semifinal 1")).toBeTruthy();
		expect(within(msi).getByText("Bo5")).toBeTruthy();
		// The series itself: crests, short names and «vs».
		const series = seriesIn(40, "msi") as HTMLElement;
		expect(within(series).getByText("T1")).toBeTruthy();
		expect(within(series).getByText("vs")).toBeTruthy();
		expect(within(series).getByText("GEN")).toBeTruthy();
		expect(series.textContent).not.toMatch(/Bo5|Semifinal|Playoffs/);
		// The place in the day stays out of the week.
		expect(grid().textContent).not.toMatch(/Series \d+ of \d+/);
		// A played series shows its result; its group keeps the format.
		const played = seriesIn(39, "played") as HTMLElement;
		expect(within(played).getByText("1 – 2")).toBeTruthy();
		expect(within(group(played)).getByText("Bo3")).toBeTruthy();
		expect(within(group(played)).getByText("Rounds 1-2")).toBeTruthy();
		cleanup();
		// Four series of one group: the header once, then four lines.
		await show({ mode: "week", day: 50 });
		const busy = cell(50) as HTMLElement;
		expect(busy.querySelectorAll("[data-group]").length).toBe(1);
		expect(within(busy).getAllByText("Matchday 4").length).toBe(1);
		expect(within(busy).getAllByText("Bo3").length).toBe(1);
		expect(busy.querySelectorAll("[data-series]").length).toBe(4);
	});

	it("inside one competition the groups do not repeat its name", async () => {
		await show({ mode: "week", showCompetition: false });
		const msi = group(seriesIn(40, "msi"));
		expect(within(msi).queryByText("MSI")).toBeNull();
		expect(within(msi).queryByRole("img", { name: "MSI" })).toBeNull();
		expect(within(msi).getByText("Playoffs")).toBeTruthy();
		expect(within(msi).getByText("Semifinal 1")).toBeTruthy();
	});

	it("in the month, one line per series: where it is played stays in its tooltip", async () => {
		await show({ mode: "month" });
		const played = seriesIn(39, "played") as HTMLElement;
		expect(within(played).getByText("1 – 2")).toBeTruthy();
		expect(played.getAttribute("data-tooltip-heading")).toBe(
			"LCK, Winter Split, Rounds 1-2, matchday 4",
		);
		expect(grid().textContent).not.toMatch(/Rounds 1-2|Matchday|Bo\d/);
		expect(grid().textContent).not.toMatch(/\d+ of \d+/);
	});

	it("in the day, a group says where once and each row keeps its order", async () => {
		await show({ mode: "day", day: 40 });
		const rows = screen
			.getAllByRole("listitem")
			.map((item) => item.firstElementChild as HTMLElement);
		const row = rows.find((item) => item.getAttribute("data-series") === "msi");
		expect(row?.getAttribute("aria-label")).toBe(msiLabel);
		const inRow = within(row as HTMLElement);
		expect(inRow.getByRole("img", { name: "MSI" })).toBeTruthy();
		expect(inRow.getByText("MSI")).toBeTruthy();
		expect(inRow.getByText("Playoffs")).toBeTruthy();
		expect(inRow.getByText("Semifinal 1")).toBeTruthy();
		expect(inRow.getByText("Bo5")).toBeTruthy();
		expect(inRow.getByText("Series 2 of 4")).toBeTruthy();
		cleanup();
		// Four series of one group: only the first names it.
		await show({ mode: "day", day: 50 });
		const [first, second] = screen
			.getAllByRole("listitem")
			.map((item) => item.firstElementChild as HTMLElement);
		expect(within(first as HTMLElement).getByText("Matchday 4")).toBeTruthy();
		expect(within(second as HTMLElement).queryByText("Matchday 4")).toBeNull();
		expect(within(second as HTMLElement).queryByText("LCK")).toBeNull();
		expect(within(second as HTMLElement).queryByText("Bo3")).toBeNull();
		expect(
			within(second as HTMLElement).getByText("Series 2 of 4"),
		).toBeTruthy();
	});

	it("says it in Spanish, without codes or separators", async () => {
		await show({ mode: "day", day: 40 }, "es-ES");
		const row = document.querySelector('[data-series="msi"]');
		expect(row?.getAttribute("aria-label")).toBe(
			"MSI, Playoffs, semifinal 1, Bo5, serie 2 de 4: T1 contra Gen.G",
		);
		expect(screen.getByText("Serie 2 de 4")).toBeTruthy();
		expect(screen.getAllByText("Jornada 4").length).toBe(2);
		for (const mark of ["·", "|", "•", "/"])
			expect(document.body.textContent).not.toContain(mark);
		cleanup();
		// The week is narrow: «vs», as said in Spanish esports, not «contra».
		await show({ mode: "week" }, "es-ES");
		expect(
			within(seriesIn(40, "msi") as HTMLElement).getByText("vs"),
		).toBeTruthy();
	});
});

// #990: the month shows as many series of each day as fit its row, the
// leagues that play that day and «N more» for the rest. The grid's height
// is the one it gets at 1280×720 (473 px) and at 1920×1080 (784 px).
describe("month view, the series and leagues of each day", () => {
	const showMonth = async (height: number) => {
		vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(
			height,
		);
		await show({ mode: "month" });
	};
	const seriesOf = (day: number) =>
		[...(cell(day) as HTMLElement).querySelectorAll("[data-series]")].map(
			(series) => series.getAttribute("data-series"),
		);
	const leaguesOf = (day: number) =>
		within(
			within(cell(day) as HTMLElement).getByRole("list", { name: "Leagues" }),
		)
			.getAllByRole("img")
			.map(
				(logo) => logo.getAttribute("aria-label") ?? logo.getAttribute("alt"),
			);
	const more = (day: number) =>
		within(cell(day) as HTMLElement).queryByRole("button", { name: /more$/ })
			?.textContent ?? null;

	afterEach(() => vi.restoreAllMocks());

	it("at 1280×720, two series a day and «N more» for the rest", async () => {
		await showMonth(473);
		expect(seriesOf(39)).toEqual(["played"]);
		expect(more(39)).toBeNull();
		expect(seriesOf(40)).toEqual(["today", "msi"]);
		expect(more(40)).toBe("1 more");
		expect(seriesOf(47)).toEqual(["busy-day-0", "busy-day-1"]);
		expect(more(47)).toBe("6 more");
	});

	it("at 1920×1080, five series a day", async () => {
		await showMonth(784);
		expect(seriesOf(40)).toEqual(["today", "msi", "lec"]);
		expect(more(40)).toBeNull();
		expect(seriesOf(47)).toEqual([
			"busy-day-0",
			"busy-day-1",
			"busy-day-2",
			"busy-day-3",
			"busy-day-4",
		]);
		expect(more(47)).toBe("3 more");
	});

	it("names every league that plays that day, also the hidden ones", async () => {
		await showMonth(473);
		expect(leaguesOf(39)).toEqual(["LCK"]);
		expect(leaguesOf(40)).toEqual(["LCK", "MSI", "LEC"]);
		expect(leaguesOf(47)).toEqual(["LPL", "LEC"]);
		const msi = within(cell(40) as HTMLElement)
			.getByRole("img", { name: "MSI" })
			.closest("li");
		expect(msi?.getAttribute("data-tooltip")).toBe("MSI");
	});

	it("inside one competition, without the leagues and one series more", async () => {
		vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(473);
		await show({ mode: "month", showCompetition: false });
		expect(
			within(cell(40) as HTMLElement).queryByRole("list", { name: "Leagues" }),
		).toBeNull();
		expect(seriesOf(40)).toEqual(["today", "msi", "lec"]);
	});
});

describe("views", () => {
	it("switches between day, week and month keeping the day", async () => {
		const user = await show({ mode: "week", day: 50 });
		await user.click(screen.getByRole("radio", { name: "Month" }));
		expect(title().textContent).toBe("February 2026");
		await user.click(screen.getByRole("radio", { name: "Day" }));
		expect(title().textContent).toBe("Friday, February 20, 2026");
	});

	it("speaks Spanish", async () => {
		await show({ mode: "week" }, "es-ES");
		expect(title().textContent).toMatch(/^9\s?–\s?15 de febrero de 2026$/);
		expect(screen.getByRole("button", { name: "Hoy" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Anterior" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Siguiente" })).toBeTruthy();
		expect(screen.getByRole("radio", { name: "Semana" })).toBeTruthy();
		expect(cell(40)?.getAttribute("aria-label")).toBe(
			"martes, 10 de febrero, 3 series",
		);
		expect(document.body.textContent).not.toContain("·");
	});
});

describe("sticky header", () => {
	// #608: with collapsed borders the table paints them, so they scroll away
	// under the sticky day names and leave a gap. Each cell draws its own.
	it.each(["week", "month"] as const)(
		"in the %s view each day name draws its own borders",
		async (mode) => {
			await show({ mode });
			expect(grid().className).not.toContain("border-collapse");
			expect(grid().className).toContain("border-separate");
			for (const header of within(grid()).getAllByRole("columnheader")) {
				expect(header.className).toContain("sticky");
				expect(header.className).toMatch(/\bborder-t\b/);
				expect(header.className).toMatch(/\bborder-b\b/);
			}
		},
	);
});
