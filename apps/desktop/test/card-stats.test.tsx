import {
	PLAYER_STATS,
	type PlayerStatKey,
	type PlayerStatLine,
	type StatFigure,
} from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { StatsChart } from "../src/renderer/database/card/chart";
import type { StatChoice } from "../src/renderer/database/card/use-card-stats";
import { type Middle, Versus } from "../src/renderer/database/card/versus";
import { WheelView } from "../src/renderer/database/card/views";
import { databasePlayers } from "../src/renderer/database/database-filters";
import type { StatSeason } from "../src/renderer/database/stat-text";
import type { CoreApi } from "../src/shared/bridge";
import { realDatabase } from "./real-database";
import { hostCore, renderWithCore } from "./season-core";

// The «Estadísticas» view of the player card (plan 42, E7: U1–U3, U9; #2002).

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

const adcs = databasePlayers(realDatabase()).filter(
	({ role }) => role === "bot",
);
const found = adcs.find(({ id }) => id === "Ruler");
const rivals = adcs.filter((one) => one !== found).slice(0, 2);
const [first, second] = rivals;
if (!found || !first || !second) throw new Error("no players");
const ruler = found;

interface Answers {
	/** The year in play; without it the card is outside a career. */
	year?: number;
	years?: readonly number[];
	previousYear?: number | null;
	/** By season; any other has none. */
	lines?: Partial<Record<StatSeason, readonly PlayerStatLine[]>>;
	choice?: StatChoice;
	/** Between two players. */
	middle?: Middle;
	/** What the lines of a season and some players wait for. */
	wait?: (season: StatSeason, players: readonly string[]) => Promise<void>;
}

/** The core with the seasons and the lines of a test. */
const statsCore = ({
	year,
	years = [],
	previousYear = 2026,
	lines = { previous: [line()] },
	wait = async () => {},
}: Answers): CoreApi => ({
	...hostCore(),
	query: async (request) => {
		const answer = async (season: StatSeason) => {
			const { players } = request.params as { players: string[] };
			await wait(season, players);
			return {
				ok: true as const,
				view: {
					year: season === "previous" ? previousYear : season,
					lines: (lines[season] ?? []).filter(({ player }) =>
						players.includes(player),
					),
				},
			};
		};
		if (request.kind === "season.overview")
			return { ok: true, view: { year, competitions: [] } };
		if (request.kind === "career.trajectory")
			return {
				ok: true,
				view: { stints: years.map((each) => ({ year: each })) },
			};
		if (request.kind === "career.stats")
			return answer((request.params as { season: StatSeason }).season);
		return answer("previous");
	},
});

function Card({
	career,
	choice: first,
	middle,
}: {
	career: boolean;
	choice: StatChoice;
	middle: Middle;
}) {
	const [choice, setChoice] = useState(first);
	const [rival, setRival] = useState<(typeof rivals)[number]>();
	return (
		<>
			{rivals.map((one) => (
				<button key={one.id} type="button" onClick={() => setRival(one)}>
					{`Against ${one.handle}`}
				</button>
			))}
			<StatsChart
				source={{ sessionId: 1, career }}
				player={ruler}
				rival={rival}
				choice={choice}
				onChoose={setChoice}
			>
				{(chart) =>
					rival ? (
						<Versus
							chart={chart}
							middle={middle}
							names={["Ruler", rival.handle]}
							hub={null}
						/>
					) : (
						<WheelView chart={chart} name="Ruler" hub={null} />
					)
				}
			</StatsChart>
		</>
	);
}

async function show(answers: Answers = {}, locale = "en-US") {
	await renderWithCore(
		<Card
			career={answers.year !== undefined}
			choice={answers.choice ?? {}}
			middle={answers.middle ?? "bars"}
		/>,
		statsCore(answers),
		locale,
	);
	await screen.findByRole("combobox", { name: /^(Season|Temporada)$/ });
	return userEvent.setup();
}

const wedge = async (stat: string) => {
	await screen.findByRole("slider");
	const element = document.querySelector<SVGGElement>(`[data-wedge="${stat}"]`);
	if (!element) throw new Error(`no wedge of ${stat}`);
	return element;
};

/** What the wheel says of a stat with the mouse over it. */
async function detail(stat: string, name: string) {
	await userEvent.setup().hover(await wedge(stat));
	return screen.getByRole("region", { name }).textContent;
}
const reading = () => screen.getByRole("list", { name: "Percentiles: Ruler" });
const season = () =>
	screen.getByRole("combobox", { name: "Season" }).textContent;
const missing = (reason: string, cohort: number, sample = 40): StatFigure =>
	({ value: 31, sample, percentile: null, reason, cohort }) as StatFigure;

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
		await show({ lines: { previous: [line({}, { games, wins })] } }, locale);
		expect(await screen.findByText(summary)).toBeTruthy();
	},
);

describe("season selector (U1)", () => {
	test("outside a career it offers only the real season, with its year", async () => {
		const user = await show();
		expect(season()).toContain("Real season 2026");
		await user.click(screen.getByRole("combobox", { name: "Season" }));
		expect(
			screen.getAllByRole("option").map((option) => option.textContent),
		).toEqual(["Real season 2026"]);
	});

	test("in a career it adds each of its seasons and changes between them", async () => {
		const user = await show({
			year: 2028,
			years: [2027, 2028],
			lines: {
				2028: [line({}, { games: 9 })],
				2027: [line({}, { games: 31 })],
			},
		});
		expect(season()).toContain("2028 season");
		await user.click(screen.getByRole("combobox", { name: "Season" }));
		expect(
			screen.getAllByRole("option").map((option) => option.textContent),
		).toEqual(["2028 season", "2027 season", "Real season 2026"]);
		await user.click(screen.getByRole("option", { name: "2027 season" }));
		expect(await screen.findByText(/^31 games/)).toBeTruthy();
	});

	test("a career opens on last season until he has eight games in this one", async () => {
		await show({
			year: 2027,
			lines: { previous: [line()], 2027: [line({}, { games: 7 })] },
		});
		expect(season()).toContain("Real season 2026");
	});

	test("the real season names Leaguepedia as its source in the selector's tooltip", async () => {
		await show();
		const select = screen.getByRole("combobox", { name: "Season" });
		expect(select.dataset.tooltip).toBe("Data from Leaguepedia (CC BY-SA 3.0)");
	});
});

describe("figures and percentiles (U2)", () => {
	test("each stat shows its figure in four groups", async () => {
		await show({
			lines: {
				previous: [
					line({ gd15: ranked(312, 72), goldShare: ranked(2345, 90) }),
				],
			},
		});
		await screen.findByRole("slider");
		expect(
			within(reading())
				.getAllByRole("listitem")
				.map((item) => item.textContent?.replace(/:.*/, "")),
		).toEqual(["Lane", "Gold and damage", "Fights", "Vision"]);
		const rim = (stat: string) =>
			document.querySelector(`[data-name="${stat}"]`)?.textContent;
		expect(rim("gd15")).toBe("GD@15+312");
		expect(rim("goldShare")).toBe("GOLD%23.5%");
	});

	test("the detail gives the full name, the formula, the median, the rank and the sample", async () => {
		await show({ lines: { previous: [line({ gd15: ranked(312, 72) })] } });
		const text = await detail("gd15", "Gold difference at 15 min");
		for (const part of [
			"Their gold minus their lane rival's at 15:00, on average.",
			"Ruler+312",
			"LCK ADC median",
			"Better than 72% of the ADCs in LCK (10 with 8 games or more).",
			"Sample: 40 games.",
		])
			expect(text).toContain(part);
	});

	test("the lists say what is above and below the median, by its full name", async () => {
		await show({
			lines: {
				previous: [line({ gd15: ranked(312, 72), vspm: ranked(12, 20) })],
			},
		});
		const listed = async (name: string) =>
			within(await screen.findByRole("region", { name }))
				.getAllByRole("listitem")
				.map((item) => item.textContent);
		expect(await listed("Above")).toEqual([
			expect.stringMatching(/^Gold difference at 15 min\+312/),
		]);
		expect(await listed("Below")).toHaveLength(1);
	});

	test("each list keeps to three, so two-line names fit under the selects", async () => {
		const high = ranked(1, 90);
		await show({
			lines: {
				previous: [line({ gpm: high, cspm: high, dpm: high, vspm: high })],
			},
		});
		const above = await screen.findByRole("region", { name: "Above" });
		expect(within(above).getAllByRole("listitem")).toHaveLength(3);
	});

	test("with few games there is no median and the detail says how many", async () => {
		await show({
			lines: {
				previous: [
					line({ kda: missing("few-games", 10, 3) }, { games: 3, wins: 1 }),
				],
			},
		});
		const text = await detail("kda", "KDA");
		expect(text).toContain("Few games: 3 of 8.");
		expect(text).not.toContain("median");
	});

	test.each([
		[
			"small-cohort",
			"Too few players to compare: 3 of 5 with 8 games or more.",
		],
		["international", "No percentile in internationals."],
		["neutral", "No percentile: neither better nor worse."],
	])("%s says why there is no percentile", async (reason, words) => {
		await show({ lines: { previous: [line({ kda: missing(reason, 3) })] } });
		expect(await detail("kda", "KDA")).toContain(words);
	});

	test("solo kills show the total and, in the detail, how many per game", async () => {
		await show({
			lines: {
				previous: [
					line({ soloKills: ranked(12, 60), soloKillsPerGame: ranked(30, 60) }),
				],
			},
		});
		const text = await detail("soloKills", "Solo kills");
		expect(text).toContain("12");
		expect(text).toContain("0.30 per game.");
	});

	test("in a career season, damage taken and wards are estimates, and why", async () => {
		await show({ year: 2027, lines: { 2027: [line()] } });
		await screen.findByRole("slider");
		expect(reading().textContent?.match(/\(estimated\)/g)).toHaveLength(4);
		await userEvent.setup().hover(await wedge("wpm"));
		expect(screen.getByText(/The simulation estimates it/)).toBeTruthy();
	});

	test("the real season's figures are real: no estimated mark", async () => {
		await show();
		await screen.findByRole("slider");
		expect(reading().textContent).not.toContain("estimated");
	});
});

describe("no data (U3)", () => {
	test("a player without games in the real season sees «No data» and can change it", async () => {
		await show({ lines: {} });
		expect(await screen.findByText("No data for the real season")).toBeTruthy();
		expect(screen.queryByRole("slider")).toBeNull();
		expect(season()).toContain("Real season 2026");
	});

	test("a career season without games names its year", async () => {
		await show({ year: 2027, lines: {}, choice: { season: 2027 } });
		expect(await screen.findByText("No data for the 2027 season")).toBeTruthy();
	});

	test("a career created before the real season's stats shows no year", async () => {
		await show({ previousYear: null, lines: {} });
		await screen.findByText("No data for the real season");
		expect(season()).not.toMatch(/\d/);
	});

	test("an LPL line shows a dash where Riot's timelines are missing, and says why", async () => {
		const gone = { ...missing("no-data", 0, 0), value: null } as StatFigure;
		await show({
			lines: { previous: [line({ gd15: gone }, { league: "LPL" })] },
		});
		const text = await detail("gd15", "Gold difference at 15 min");
		expect(text).toContain("—");
		expect(text).toContain("No timeline data in the LPL.");
	});

	test("without any percentile the figures stay and the reason is beside them", async () => {
		const few = Object.fromEntries(
			(Object.keys(PLAYER_STATS) as PlayerStatKey[]).map((key) => [
				key,
				missing("few-games", 10, 3),
			]),
		);
		await show({ lines: { previous: [line(few, { games: 3 })] } });
		expect(
			await screen.findByText("No percentiles. Few games: 3 of 8."),
		).toBeTruthy();
		expect(screen.queryByRole("region", { name: "Above" })).toBeNull();
	});
});

test("a player with two lines chooses between them, the one with more games first", async () => {
	const user = await show({
		lines: {
			previous: [
				line({}, { league: "LCS", games: 12, wins: 5 }),
				line({}, { league: "LCK", games: 30, wins: 20 }),
			],
		},
	});
	await screen.findByText("30 games, 20 wins");
	await user.click(screen.getByRole("combobox", { name: "League and role" }));
	expect(
		screen.getAllByRole("option").map((option) => option.textContent),
	).toEqual(["LCK, ADC", "LCS, ADC"]);
	await user.click(screen.getByRole("option", { name: "LCS, ADC" }));
	await waitFor(() =>
		expect(screen.getByText("12 games, 5 wins")).toBeTruthy(),
	);
});

test("U9: the abbreviations are the same in Spanish, with the full name in Spanish", async () => {
	await show(
		{ lines: { previous: [line({ gd15: ranked(312, 72) })] } },
		"es-ES",
	);
	expect(await detail("gd15", "Diferencia de oro a los 15 min")).toContain(
		"Mejor que el 72 % de los ADC de LCK (10 con 8 partidas o más).",
	);
	expect(
		[...document.querySelectorAll("[data-name] tspan")].length,
	).toBeGreaterThan(0);
	for (const [stat, name] of [
		["cspm", "CSPM"],
		["goldShare", "GOLD%"],
		["deathShare", "DTH%"],
	] as const)
		expect(
			document.querySelector(`[data-name="${stat}"]`)?.textContent,
		).toContain(name);
});

describe("two players", () => {
	const against = (user: ReturnType<typeof userEvent.setup>, who = first) =>
		user.click(screen.getByRole("button", { name: `Against ${who.handle}` }));
	const bars = () =>
		within(screen.getByRole("list", { name: "Bars" }))
			.getAllByRole("listitem")
			.map((bar) => bar.getAttribute("aria-label"));
	const theirs = (stats: Parameters<typeof line>[0], who = first) =>
		line(stats, { player: who.id });

	test("the bars are the six stats that tell the most, with both figures", async () => {
		const user = await show({
			lines: {
				previous: [
					line({ gd15: ranked(312, 72) }),
					theirs({ gd15: ranked(-90, 30) }),
				],
			},
		});
		await against(user);
		await waitFor(() => expect(bars()[0]).toMatch(/: Ruler \+312, .* -90$/));
		expect(bars().map((bar) => bar?.replace(/: Ruler.*/, ""))).toEqual([
			"Gold difference at 15 min",
			"CS per minute",
			"Damage to champions per minute",
			"KDA",
			"Kill participation",
			"Vision score per minute",
		]);
	});

	test("the line with the most games of the rival is the one compared", async () => {
		const user = await show({
			lines: {
				previous: [
					line(),
					line({ gd15: ranked(5, 50) }, { player: first.id, games: 9 }),
					line({ gd15: ranked(77, 60) }, { player: first.id, games: 30 }),
				],
			},
		});
		await against(user);
		await waitFor(() => expect(bars()[0]).toMatch(/\+77$/));
	});

	test("a rival without games says so, by name", async () => {
		const user = await show();
		await against(user);
		expect(
			await screen.findByText(`${first.handle}: No data for the real season`),
		).toBeTruthy();
	});

	test("on the wheel, the estimates of both have their mark", async () => {
		const user = await show({
			year: 2027,
			lines: { 2027: [line(), theirs({ wpm: ranked(200, 60) })] },
			middle: "wheel",
		});
		await against(user);
		await waitFor(() =>
			expect(
				screen.getByRole("list", { name: /^Percentiles: Ruler and/ })
					.textContent,
			).toMatch(/\(estimated\) \/ [\d.]+ \(estimated\)/),
		);
		await user.hover(await wedge("wpm"));
		expect(document.querySelector('[data-slot="hub"]')?.textContent).toMatch(
			/^[\d.]+\*[\d.]+\*$/,
		);
	});

	describe("while the core answers", () => {
		const held = () => {
			let release = () => {};
			const gate = new Promise<void>((resolve) => {
				release = resolve;
			});
			return { gate, release: () => release() };
		};

		test("another season: the one there was stays whole, under its own name", async () => {
			const { gate, release } = held();
			const user = await show({
				year: 2028,
				years: [2027, 2028],
				lines: {
					2028: [line({}, { games: 9 })],
					2027: [line({}, { games: 31 })],
				},
				wait: async (asked) => {
					if (asked === 2027) await gate;
				},
			});
			await screen.findByText(/^9 games/);
			await user.click(screen.getByRole("combobox", { name: "Season" }));
			await user.click(screen.getByRole("option", { name: "2027 season" }));
			expect(screen.getByText(/^9 games/)).toBeTruthy();
			expect(screen.getByRole("slider")).toBeTruthy();
			expect(season()).toContain("2028 season");
			release();
			expect(await screen.findByText(/^31 games/)).toBeTruthy();
			expect(season()).toContain("2027 season");
		});

		test("another rival: his own figures stay, and nobody else's take the new name", async () => {
			const { gate, release } = held();
			const user = await show({
				lines: {
					previous: [
						line({ gd15: ranked(312, 72) }),
						theirs({ gd15: ranked(11, 50) }),
						theirs({ gd15: ranked(22, 55) }, second),
					],
				},
				wait: async (_, players) => {
					if (players.includes(second.id)) await gate;
				},
			});
			await against(user);
			await waitFor(() => expect(bars()[0]).toMatch(/\+11$/));
			await against(user, second);
			expect(bars()[0]).toBe(
				`Gold difference at 15 min: Ruler +312, ${second.handle} —`,
			);
			expect(season()).toContain("Real season 2026");
			// Not known yet is not the same as none.
			expect(screen.queryByText(/No data/)).toBeNull();
			release();
			await waitFor(() => expect(bars()[0]).toMatch(/\+22$/));
		});
	});
});
