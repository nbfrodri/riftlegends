import {
	PLAYER_STATS,
	type PlayerStatKey,
	type PlayerStatLine,
	type StatFigure,
} from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { PlayerStatsView } from "../src/renderer/database/player-stats";
import { StatRadar } from "../src/renderer/database/stat-radar";
import { renderInLocale } from "./render-in-locale";

// The «Estadísticas» view of the player card (plan 42, E7: U1–U3, U9).

afterEach(cleanup);

const ranked = (value: number, percentile: number): StatFigure => ({
	value,
	sample: 40,
	percentile,
	cohort: 10,
});

/** A line where every stat ranks 50, with `stats` on top. */
function line(
	stats: Partial<Record<PlayerStatKey, StatFigure>> = {},
	rest: Partial<PlayerStatLine> = {},
): PlayerStatLine {
	const base = Object.fromEntries(
		(Object.keys(PLAYER_STATS) as PlayerStatKey[]).map((key) => [
			key,
			ranked(100, 50),
		]),
	) as Record<PlayerStatKey, StatFigure>;
	return {
		player: "Ruler",
		league: "LCK",
		role: "bot",
		games: 40,
		wins: 30,
		stats: { ...base, ...stats },
		...rest,
	};
}

async function show(
	props: Partial<Parameters<typeof PlayerStatsView>[0]> = {},
	locale = "en-US",
) {
	const onSeasonChange = vi.fn();
	await renderInLocale(
		<PlayerStatsView
			seasons={["previous"]}
			previousYear={2026}
			season="previous"
			onSeasonChange={onSeasonChange}
			lines={[line()]}
			{...props}
		/>,
		locale,
	);
	return { onSeasonChange, user: userEvent.setup() };
}

/** The term of a stat by its abbreviation, and the figure beside it. */
const row = (abbreviation: string) => {
	const term = screen.getByText(abbreviation, { selector: "dt *, dt" });
	const dt = term.closest("dt") as HTMLElement;
	return { dt, dd: dt.nextElementSibling as HTMLElement };
};

test.each([
	["en-US", 0, 0, "0 games, 0 wins"],
	["en-US", 1, 1, "1 game, 1 win"],
	["en-US", 3, 1, "3 games, 1 win"],
	["es-ES", 0, 0, "0 partidas, 0 victorias"],
	["es-ES", 1, 0, "1 partida, 0 victorias"],
	["es-ES", 3, 1, "3 partidas, 1 victoria"],
	["es-ES", 3, 2, "3 partidas, 2 victorias"],
] as const)(
	"%s: %s games and %s wins",
	async (locale, games, wins, summary) => {
		await show({ lines: [line({}, { games, wins })] }, locale);
		expect(screen.getByText(summary)).toBeTruthy();
	},
);

describe("season selector (U1)", () => {
	test("outside a career it offers only the real season, with its year", async () => {
		const { user } = await show();
		const select = screen.getByRole("combobox", { name: "Season" });
		expect(select.textContent).toContain("Real season 2026");
		await user.click(select);
		expect(
			screen.getAllByRole("option").map((option) => option.textContent),
		).toEqual(["Real season 2026"]);
	});

	test("in a career it adds each season of the career and says which one changed", async () => {
		const { user, onSeasonChange } = await show({
			seasons: [2028, 2027, "previous"],
			season: 2028,
		});
		const select = screen.getByRole("combobox", { name: "Season" });
		expect(select.textContent).toContain("2028 season");
		await user.click(select);
		expect(
			screen.getAllByRole("option").map((option) => option.textContent),
		).toEqual(["2028 season", "2027 season", "Real season 2026"]);
		await user.click(screen.getByRole("option", { name: "2027 season" }));
		expect(onSeasonChange).toHaveBeenCalledWith(2027);
	});

	test("the real season names Leaguepedia as its source in the selector's tooltip", async () => {
		await show();
		const select = screen.getByRole("combobox", { name: "Season" });
		expect(select.dataset.tooltip).toBe("Data from Leaguepedia (CC BY-SA 3.0)");
	});
});

describe("figures and percentiles (U2)", () => {
	test("each stat shows its figure in four groups, with the games behind the line", async () => {
		await show({
			lines: [line({ gd15: ranked(312, 72), goldShare: ranked(2345, 90) })],
		});
		expect(
			screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent),
		).toEqual(["Lane", "Gold and damage", "Fights", "Vision"]);
		expect(row("GD@15").dd.textContent).toContain("+312");
		expect(row("GOLD%").dd.textContent).toContain("23.5%");
		expect(screen.getByText("40 games, 30 wins")).toBeTruthy();
	});

	test("the tooltip gives the full name, the formula, the sample and the percentile", async () => {
		await show({ lines: [line({ gd15: ranked(312, 72) })] });
		const { dt } = row("GD@15");
		expect(dt.dataset.tooltipHeading).toBe("Gold difference at 15 min");
		expect(dt.dataset.tooltip).toBe(
			"Their gold minus their lane rival's at 15:00, on average. Sample: 40 games. Better than 72% of the ADCs in LCK (10 with 8 games or more).",
		);
	});

	test("the percentile bar is as wide as the percentile and the screen reader hears it", async () => {
		await show({ lines: [line({ gd15: ranked(312, 72) })] });
		const { dd } = row("GD@15");
		const fill = dd.querySelector<HTMLElement>(
			'[data-slot="percentile-bar"] > span',
		);
		expect(fill?.style.width).toBe("72%");
		expect(dd.textContent).toContain("Percentile 72");
	});

	test("with few games there is no bar fill and the tooltip says how many", async () => {
		await show({
			lines: [
				line(
					{
						kda: {
							value: 31,
							sample: 3,
							percentile: null,
							reason: "few-games",
							cohort: 10,
						},
					},
					{ games: 3, wins: 1 },
				),
			],
		});
		const { dt, dd } = row("KDA");
		expect(dt.dataset.tooltip).toContain("Few games: 3 of 8.");
		expect(dd.querySelector('[data-slot="percentile-bar"] > span')).toBeNull();
		expect(dd.textContent).toContain("Few games: 3 of 8.");
	});

	test("a cohort too small, an international and a neutral stat say why there is no percentile", async () => {
		await show({
			lines: [
				line({
					kda: {
						value: 31,
						sample: 40,
						percentile: null,
						reason: "small-cohort",
						cohort: 3,
					},
					dpm: {
						value: 5000,
						sample: 40,
						percentile: null,
						reason: "international",
						cohort: 0,
					},
					damageTakenShare: {
						value: 2000,
						sample: 40,
						percentile: null,
						reason: "neutral",
						cohort: 10,
					},
				}),
			],
		});
		expect(row("KDA").dt.dataset.tooltip).toContain(
			"Too few players to compare: 3 of 5 with 8 games or more.",
		);
		expect(row("DPM").dt.dataset.tooltip).toContain(
			"No percentile in internationals.",
		);
		expect(row("DTK%").dt.dataset.tooltip).toContain(
			"No percentile: neither better nor worse.",
		);
	});

	test("solo kills show the total and, in the tooltip, how many per game", async () => {
		await show({
			lines: [
				line({
					soloKills: ranked(12, 60),
					soloKillsPerGame: ranked(30, 60),
				}),
			],
		});
		expect(row("SOLO").dd.textContent).toContain("12");
		expect(row("SOLO").dt.dataset.tooltip).toContain("0.30 per game.");
	});

	test("in a career season, damage taken and wards carry the estimated mark", async () => {
		await show({ seasons: [2027, "previous"], season: 2027 });
		for (const abbreviation of ["DTK%", "WPM", "WCPM", "CWPM"])
			expect(row(abbreviation).dd.textContent).toContain("Estimated");
		expect(row("GPM").dd.textContent).not.toContain("Estimated");
	});

	test("the real season's figures are real: no estimated mark", async () => {
		await show();
		expect(row("WPM").dd.textContent).not.toContain("Estimated");
	});
});

describe("no data (U3)", () => {
	test("a player without games in the real season sees «No data»", async () => {
		await show({ lines: [] });
		expect(screen.getByText("No data for the real season")).toBeTruthy();
		expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
	});

	test("a career season without games names its year", async () => {
		await show({ seasons: [2027, "previous"], season: 2027, lines: [] });
		expect(screen.getByText("No data for the 2027 season")).toBeTruthy();
	});

	test("a career created before the real season's stats shows no year", async () => {
		const { user } = await show({ previousYear: null, lines: [] });
		const select = screen.getByRole("combobox", { name: "Season" });
		expect(select.textContent).toContain("Real season");
		await user.click(select);
		expect(screen.getByRole("option").textContent).toBe("Real season");
	});

	test("an LPL line shows a dash where Riot's timelines are missing, and says why", async () => {
		const missing: StatFigure = {
			value: null,
			sample: 0,
			percentile: null,
			reason: "no-data",
			cohort: 0,
		};
		await show({
			lines: [line({ gd15: missing, wpm: missing }, { league: "LPL" })],
		});
		const { dt, dd } = row("GD@15");
		expect(dd.textContent).toContain("—");
		expect(dt.dataset.tooltip).toContain("No timeline data in the LPL.");
		expect(row("WPM").dt.dataset.tooltip).toContain(
			"No timeline data in the LPL.",
		);
	});

	test("outside the LPL a missing figure says there are no games with it", async () => {
		await show({
			seasons: [2027],
			season: 2027,
			lines: [
				line({
					wpm: {
						value: null,
						sample: 0,
						percentile: null,
						reason: "no-data",
						cohort: 0,
					},
				}),
			],
		});
		expect(row("WPM").dt.dataset.tooltip).toContain(
			"No games with this figure.",
		);
	});
});

describe("a player with two lines in a season", () => {
	test("chooses between them, the one with more games first", async () => {
		const { user } = await show({
			lines: [
				line({}, { league: "LCS", games: 12, wins: 5 }),
				line({}, { league: "LCK", games: 30, wins: 20 }),
			],
		});
		const choice = screen.getByRole("radiogroup", { name: "League and role" });
		expect(
			within(choice)
				.getAllByRole("radio")
				.map((radio) => radio.closest("label")?.textContent),
		).toEqual(["LCK, ADC", "LCS, ADC"]);
		expect(screen.getByText("30 games, 20 wins")).toBeTruthy();
		await user.click(within(choice).getByText("LCS, ADC"));
		expect(screen.getByText("12 games, 5 wins")).toBeTruthy();
	});
});

describe("languages (U9)", () => {
	test("the pro abbreviations are the same in Spanish, with the full name in Spanish", async () => {
		await show({ lines: [line({ gd15: ranked(312, 72) })] }, "es-ES");
		const { dt } = row("GD@15");
		expect(dt.dataset.tooltipHeading).toBe("Diferencia de oro a los 15 min");
		expect(dt.dataset.tooltip).toContain(
			"Mejor que el 72 % de los ADC de LCK (10 con 8 partidas o más).",
		);
		for (const abbreviation of ["CSPM", "GOLD%", "KP%", "DTH%", "VSPM"])
			expect(row(abbreviation).dt).toBeTruthy();
		expect(
			screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent),
		).toEqual(["Línea", "Oro y daño", "Peleas", "Visión"]);
	});

	test("the real-data season is «Temporada real» with its year, in Spanish", async () => {
		await show({ lines: [] }, "es-ES");
		expect(
			screen.getByRole("combobox", { name: "Temporada" }).textContent,
		).toContain("Temporada real 2026");
		expect(screen.getByText("Sin datos de la temporada real")).toBeTruthy();
	});
});

describe("stat radar", () => {
	test("reads the six percentiles of the player, survival from DTH%", async () => {
		await renderInLocale(
			<StatRadar
				series={[
					{
						handle: "Ruler",
						line: line({
							gd15: ranked(312, 72),
							cspm: ranked(95, 80),
							dpm: ranked(6000, 64),
							killParticipation: ranked(6800, 55),
							deathShare: ranked(1500, 40),
							vspm: ranked(12, 20),
						}),
					},
				]}
			/>,
		);
		const list = screen.getByRole("list", { name: "Percentiles: Ruler" });
		expect(
			within(list)
				.getAllByRole("listitem")
				.map((item) => item.textContent),
		).toEqual([
			"Lane: 72",
			"Farming: 80",
			"Damage: 64",
			"Participation: 55",
			"Survival: 40",
			"Vision: 20",
		]);
	});

	test("compares with a second player and a legend", async () => {
		await renderInLocale(
			<StatRadar
				series={[
					{ handle: "Ruler", line: line({ gd15: ranked(312, 72) }) },
					{ handle: "Viper", line: line({ gd15: ranked(100, 30) }) },
				]}
			/>,
		);
		const list = screen.getByRole("list", {
			name: "Percentiles: Ruler and Viper",
		});
		expect(within(list).getAllByRole("listitem")[0]?.textContent).toBe(
			"Lane: Ruler 72, Viper 30",
		);
		expect(
			within(screen.getByRole("list", { name: "Legend" }))
				.getAllByRole("listitem")
				.map((item) => item.textContent),
		).toEqual(["Ruler", "Viper"]);
	});

	test("without any percentile the radar is not drawn and says why", async () => {
		const few: StatFigure = {
			value: 31,
			sample: 3,
			percentile: null,
			reason: "few-games",
			cohort: 10,
		};
		const { container } = await renderInLocale(
			<StatRadar
				series={[
					{
						handle: "Ruler",
						line: line(
							Object.fromEntries(
								(Object.keys(PLAYER_STATS) as PlayerStatKey[]).map((key) => [
									key,
									few,
								]),
							),
							{ games: 3 },
						),
					},
				]}
			/>,
		);
		expect(container.querySelector('[data-slot="radar-chart"]')).toBeNull();
		expect(screen.getByText("No percentiles. Few games: 3 of 8.")).toBeTruthy();
	});
});

test("#1839 I7: Tab reaches formulas and estimated figures with descriptions", async () => {
	const { user } = await show({ seasons: [2027, "previous"], season: 2027 });
	const { dt, dd } = row("DTK%");
	expect(dt.tabIndex).toBe(0);
	dt.focus();
	expect(dt.getAttribute("aria-description")).toContain(dt.dataset.tooltip);
	expect((await screen.findByRole("tooltip")).textContent).toContain(
		dt.dataset.tooltip,
	);
	await user.tab();
	expect(dd.contains(document.activeElement)).toBe(true);
	expect(document.activeElement?.getAttribute("aria-description")).toContain(
		"The simulation estimates it",
	);
});
