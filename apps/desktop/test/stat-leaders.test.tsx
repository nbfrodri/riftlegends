import {
	PLAYER_STATS,
	type PlayerStatKey,
	type PlayerStatLine,
	type StatFigure,
} from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import type { DatabasePlayer } from "../src/renderer/database/database-filters";
import { LeadersView } from "../src/renderer/database/stat-leaders";
import { renderInLocale } from "./render-in-locale";

// «Líderes» in the Database (plan 42, E9: U7).

beforeEach(() => setViewportHeight(720));
afterEach(cleanup);

const figure = (value: number | null): StatFigure =>
	value === null
		? { value, sample: 0, percentile: null, reason: "no-data", cohort: 0 }
		: { value, sample: 20, percentile: 50, cohort: 10 };

function line(
	player: string,
	stats: Partial<Record<PlayerStatKey, number | null>>,
	rest: Partial<PlayerStatLine> = {},
): PlayerStatLine {
	return {
		player,
		league: "LCK",
		role: "mid",
		games: 20,
		wins: 10,
		stats: Object.fromEntries(
			(Object.keys(PLAYER_STATS) as PlayerStatKey[]).map((key) => [
				key,
				figure(key in stats ? (stats[key] ?? null) : 100),
			]),
		) as Record<PlayerStatKey, StatFigure>,
		...rest,
	};
}

const lines = [
	line("Faker", { gd15: 120, deathShare: 1800 }),
	line("Chovy", { gd15: 480, deathShare: 1500 }, { games: 30 }),
	line("Gone", { gd15: null, deathShare: 2200 }, { games: 12 }),
];

const card = (id: string, teamName: string) =>
	({ id, handle: id, team: teamName, teamName, role: "mid" }) as DatabasePlayer;
const players = new Map([
	["Faker", card("Faker", "T1")],
	["Chovy", card("Chovy", "Gen.G")],
]);

async function show(
	props: Partial<Parameters<typeof LeadersView>[0]> = {},
	locale = "en-US",
) {
	const handlers = {
		onSeasonChange: vi.fn(),
		onLeagueChange: vi.fn(),
		onRoleChange: vi.fn(),
		onOpen: vi.fn(),
	};
	await renderInLocale(
		<LeadersView
			seasons={["previous"]}
			previousYear={2026}
			season="previous"
			leagues={["LCK", "LPL"]}
			league="LCK"
			roleFilter="mid"
			lines={lines}
			players={players}
			{...handlers}
			{...props}
		/>,
		locale,
	);
	return { ...handlers, user: userEvent.setup() };
}

const headers = () =>
	screen.getAllByRole("columnheader").map((header) => header.textContent);
const body = () => screen.getAllByRole("rowgroup")[1] as HTMLElement;
const names = () =>
	within(body())
		.getAllByRole("row")
		.map((row) => within(row).getAllByRole("cell")[0]?.textContent);
const sort = (name: string) =>
	within(screen.getByRole("columnheader", { name })).getByRole("button");

describe("leaders table (U7)", () => {
	test("shows the lane group first: player, team, games and six columns", async () => {
		await show();
		expect(headers()).toEqual([
			"Player",
			"Team",
			"Games",
			"GD@10",
			"CSD@10",
			"XPD@10",
			"GD@15",
			"CSD@15",
			"XPD@15",
		]);
		expect(screen.getByRole("status").textContent).toBe(
			"3 players, 8 games or more",
		);
	});

	test("with every role it adds the role of each line", async () => {
		await show({ roleFilter: null });
		expect(headers().slice(0, 3)).toEqual(["Player", "Role", "Team"]);
	});

	test("a segmented control picks the group of columns", async () => {
		const { user } = await show();
		const groups = screen.getByRole("radiogroup", { name: "Columns" });
		await user.click(within(groups).getByText("Vision"));
		expect(headers().slice(3)).toEqual(["VSPM", "WPM", "WCPM", "CWPM"]);
		await user.click(within(groups).getByText("Fights"));
		expect(headers().slice(3)).toEqual(["KDA", "KP%", "DTH%", "SOLO", "FB%"]);
	});

	test("each stat header names it in full in its tooltip", async () => {
		await show();
		expect(sort("GD@15").dataset.tooltipHeading).toBe(
			"Gold difference at 15 min",
		);
		expect(sort("GD@15").dataset.tooltip).toBe(
			"Their gold minus their lane rival's at 15:00, on average.",
		);
	});

	test("a header sorts the best first; a missing figure goes last", async () => {
		const { user } = await show();
		await user.click(sort("GD@15"));
		expect(names()).toEqual(["Chovy", "Faker", "Gone"]);
		const groups = screen.getByRole("radiogroup", { name: "Columns" });
		await user.click(within(groups).getByText("Fights"));
		await user.click(sort("DTH%"));
		expect(names()).toEqual(["Chovy", "Faker", "Gone"]);
		expect(
			screen
				.getByRole("columnheader", { name: "DTH%" })
				.getAttribute("aria-sort"),
		).toBe("ascending");
	});

	test("shows the figures in their units and the team of each player", async () => {
		await show();
		// The most games first.
		const chovy = within(body()).getAllByRole("row")[0] as HTMLElement;
		const cells = within(chovy)
			.getAllByRole("cell")
			.map((cell) => cell.textContent);
		expect(cells[0]).toBe("Chovy");
		// The crest's initial comes before the name.
		expect(cells[1]).toMatch(/Gen\.G$/);
		expect(cells[2]).toBe("30");
		expect(cells[6]).toBe("+480");
		const gone = within(body()).getAllByRole("row")[2] as HTMLElement;
		expect(within(gone).getAllByRole("cell")[6]?.textContent).toBe("—");
	});

	test("a click opens the card of a player in the content; one who left has no card", async () => {
		const { user, onOpen } = await show();
		const rows = within(body()).getAllByRole("row");
		await user.click(rows[0] as HTMLElement);
		expect(onOpen).toHaveBeenCalledWith(
			players.get("Chovy"),
			expect.anything(),
			expect.objectContaining({ league: "LCK", role: "mid" }),
		);
		await user.click(rows[2] as HTMLElement);
		expect(onOpen).toHaveBeenCalledTimes(1);
		expect(
			within(rows[2] as HTMLElement).getAllByRole("cell")[1]?.textContent,
		).toBe("");
	});
});

describe("estimates of a career season (P1, P2)", () => {
	const marks = () =>
		document.querySelectorAll('[data-slot="estimated-mark"]').length;
	const why = "* Estimated: The simulation estimates it, like damage.";

	test("marks damage taken and wards, and says why", async () => {
		const { user } = await show({ season: 2027, seasons: [2027, "previous"] });
		expect(marks()).toBe(0);
		const groups = screen.getByRole("radiogroup", { name: "Columns" });
		await user.click(within(groups).getByText("Gold and damage"));
		// The three players' DTK%, and no other column.
		expect(marks()).toBe(3);
		const [first] = within(body()).getAllByRole("row");
		const cells = within(first as HTMLElement).getAllByRole("cell");
		const taken = cells.at(-1) as HTMLElement;
		expect(taken.textContent).toBe("1.0%* (estimated)");
		expect(
			taken.querySelector<HTMLElement>("[data-tooltip]")?.dataset.tooltip,
		).toBe(why);
		expect(sort("DTK%").dataset.tooltip).toContain(why);
		expect(sort("DMG%").dataset.tooltip).not.toContain("Estimated");
		await user.click(within(groups).getByText("Vision"));
		expect(marks()).toBe(9);
	});

	test("a figure the career lacks has nothing to mark", async () => {
		const { user } = await show({
			season: 2027,
			lines: [line("Faker", { wpm: null, wcpm: null, cwpm: null })],
		});
		await user.click(screen.getByText("Vision"));
		expect(marks()).toBe(0);
	});

	test("the real season's figures are real", async () => {
		const { user } = await show();
		await user.click(screen.getByText("Vision"));
		expect(marks()).toBe(0);
		expect(sort("WPM").dataset.tooltip).not.toContain("Estimated");
	});
});

describe("filters", () => {
	test("a search keeps both counts even when every player matches", async () => {
		const { user } = await show({ roleFilter: null });
		await user.type(screen.getByLabelText("Search"), "mid");
		expect(screen.getByRole("status").textContent).toBe(
			"3 of 3 players with 8 games or more",
		);
	});

	test("league, role and season change the query", async () => {
		const { user, onLeagueChange, onRoleChange } = await show({
			leagues: ["LCK", "LPL", "msi"],
		});
		await user.click(screen.getByRole("combobox", { name: "League" }));
		expect(
			screen.getAllByRole("option").map((option) => option.textContent),
		).toEqual(["LCK", "LPL", "MSI"]);
		await user.click(screen.getByRole("option", { name: "LPL" }));
		expect(onLeagueChange).toHaveBeenCalledWith("LPL");
		await user.click(screen.getByRole("combobox", { name: "Role" }));
		await user.click(screen.getByRole("option", { name: "All roles" }));
		expect(onRoleChange).toHaveBeenCalledWith(null);
	});
});

describe("empty list (U7)", () => {
	test("a career season without leaders says so and offers the real season", async () => {
		const { user, onSeasonChange } = await show({
			seasons: [2027, "previous"],
			season: 2027,
			lines: [],
		});
		expect(
			screen.getByText("Nobody has 8 games in LCK yet this season."),
		).toBeTruthy();
		expect(screen.queryByRole("table")).toBeNull();
		await user.click(
			screen.getByRole("button", { name: "See the real season" }),
		);
		expect(onSeasonChange).toHaveBeenCalledWith("previous");
	});

	test("the real season without data says so, with nothing else to offer", async () => {
		await show({ previousYear: null, lines: [] });
		expect(screen.getByText("No data for the real season")).toBeTruthy();
		expect(
			screen.queryByRole("button", { name: "See the real season" }),
		).toBeNull();
	});
});

test("reads the same abbreviations in Spanish", async () => {
	await show({}, "es-ES");
	expect(headers()).toEqual([
		"Jugador",
		"Equipo",
		"Partidas",
		"GD@10",
		"CSD@10",
		"XPD@10",
		"GD@15",
		"CSD@15",
		"XPD@15",
	]);
	expect(screen.getByRole("status").textContent).toBe(
		"3 jugadores, 8 partidas o más",
	);
});
