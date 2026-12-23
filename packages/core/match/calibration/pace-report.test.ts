import { describe, expect, it } from "vitest";
import towers from "../../content/real/pro-towers.json";
import timelines from "../../content/real/timelines.json";
import { lazy } from "../../test/lazy";
import { KILLS_SO_FAR, ROLE_FORM } from "../attribution/weights";
import type { Game } from "./bands";
import type { PaceGame } from "./pace";
import { formatPaceReport, reportBandRows } from "./report";
import { sample } from "./scenarios";

// The text of `pnpm calibrate:match` on games built by hand: every figure of
// the sim sits next to its pro value, in Markdown tables.
const played = lazy(() => sample(1, 0, "control")[0] as Game);
const pro = timelines.pace;

const pace: PaceGame = {
	winner: "blue",
	end: 1865,
	towers: [
		{ second: 605, side: "blue", tier: 1 },
		{ second: 1500, side: "red", tier: 2 },
		{ second: 1790, side: "blue", tier: 4 },
	],
	inhibitors: [
		{ second: 1500, side: "red" },
		{ second: 1665, side: "blue" },
	],
	gold: [{ minute: 5, blue: 8000, red: 7900 }],
};

const games = (count: number, over: Partial<Game> = {}) =>
	Array.from({ length: count }, () => ({ ...played(), pace, ...over }));

const lines = (text: string) => text.split("\n");

const section = (text: string, title: string) => {
	const parts = text.split("\n\n");
	const at = parts.indexOf(`### ${title}`);
	expect(at, title).toBeGreaterThanOrEqual(0);
	return lines(parts[at + 1] ?? "");
};

const spread = (s: { p10: number; p50: number; p90: number }) =>
	[s.p10, s.p50, s.p90]
		.map((v) => `${(v - (v % 60)) / 60}:${String(v % 60).padStart(2, "0")}`)
		.join(" / ");

describe("formatPaceReport", () => {
	const text = () => formatPaceReport("control", games(30));

	it("shows who takes the next kill, with the weights of the next round of the fit", () => {
		// Blue's mid takes every kill, so only his share is not zero.
		const mids = games(30, { takers: Array<number>(9).fill(3) });
		const rows = section(
			formatPaceReport("real", mids),
			"Who takes the next kill (sim / pro, and the weights of the fit)",
		);
		const { kills, shares } = timelines.kills.weights;
		const mid = shares.mid / 100;
		expect(rows).toHaveLength(2 + 8 + 5);
		expect(rows[9]).toBe(
			`| 7 or more kills | 1000 | ${kills[7]} | ${KILLS_SO_FAR[7]} | ${((KILLS_SO_FAR[7] * (kills[7] ?? 0)) / 1000).toFixed(0)} |`,
		);
		expect(rows[12]).toBe(
			`| mid share, % | 100.00 | ${mid.toFixed(2)} | ${ROLE_FORM.mid} | ${((ROLE_FORM.mid * mid) / 100).toFixed(0)} |`,
		);
	});

	it("opens with the pool and its games, then the bands as a table", () => {
		const parts = text().split("\n\n");
		expect(parts[0]).toBe("## Pool control (30 games)");
		const bands = lines(parts[1] ?? "");
		expect(bands.slice(0, 2)).toEqual([
			"| Band | Measured | Limit | Holds |",
			"| --- | --- | --- | --- |",
		]);
		const rows = reportBandRows("control", games(30));
		expect(bands.slice(2)).toEqual(
			rows.map(
				(r) =>
					`| ${r.band} | ${r.measured} | ${r.limit} | ${r.holds ? "yes" : "NO"} |`,
			),
		);
		expect(rows.some((r) => r.holds)).toBe(true);
		expect(rows.some((r) => !r.holds)).toBe(true);
	});

	it("compares lane towers per game by tier from 15:00, excluding base and nexus towers (#1478)", () => {
		const report = formatPaceReport(
			"real",
			games(2, {
				pace: {
					...pace,
					towers: [
						...pace.towers,
						{ second: 1199, side: "blue", tier: 1 },
						{ second: 1200, side: "blue", tier: 2 },
						{ second: 1210, side: "blue", tier: 3 },
						{ second: 2600, side: "red", tier: 2 },
					],
				},
			}),
		);
		const rows = section(report, "Lane towers per 5 min (per game, sim / pro)");
		const count = Object.values(towers.games).reduce((a, b) => a + b);
		const perGame = (falls = 0) => (falls / count).toFixed(2);
		const { outer, inner } = towers.laneTowers;
		expect(rows.slice(2)).toEqual(
			[15, 20, 25, 30, 35].map(
				(from, i) =>
					`| ${from} | ${from === 15 ? "1.00" : "0.00"} | ${perGame(outer[i]?.[0])} | ${[20, 25, 35].includes(from) ? "1.00" : "0.00"} | ${perGame(inner[i]?.[0])} |`,
			),
		);
	});

	it("gives the towers and inhibitors of each 5-minute span per game, next to the pro", () => {
		const towers = section(text(), "Towers per 5 min (per game, sim / pro)");
		expect(towers.slice(0, 2)).toEqual([
			"| From minute | Towers | Pro towers |",
			"| --- | --- | --- |",
		]);
		const proOf = (from: number, key: "towers100" | "inhibitors100") =>
			((pro.spans.find((s) => s.from === from)?.[key] ?? 0) / 100).toFixed(2);
		// Per game: one tower from minute 10 and two from minute 25.
		expect(towers.slice(2)).toEqual(
			[0, 5, 10, 15, 20, 25, 30, 35].map(
				(from) =>
					`| ${from} | ${from === 10 ? "1.00" : from === 25 ? "2.00" : "0.00"} | ${proOf(from, "towers100")} |`,
			),
		);
		const inhibitors = section(
			text(),
			"Inhibitors per 5 min (per game, sim / pro)",
		);
		expect(inhibitors[0]).toBe("| From minute | Inhibitors | Pro inhibitors |");
		expect(inhibitors[2 + 5]).toBe(
			`| 25 | 2.00 | ${proOf(25, "inhibitors100")} |`,
		);
		expect(inhibitors[2]).toBe(`| 0 | 0.00 | ${proOf(0, "inhibitors100")} |`);
	});

	it("gives the pace as clock times and minutes, against the pro", () => {
		const rows = section(text(), "Pace (P10 / P50 / P90, sim / pro)");
		expect(rows).toEqual([
			"| Measure | Sim | Pro |",
			"| --- | --- | --- |",
			`| First tower | 10:05 / 10:05 / 10:05 | ${spread(pro.firstTower)} |`,
			`| First inhibitor | 25:00 / 25:00 / 25:00 | ${spread(pro.firstInhibitor)} |`,
			`| Winner's first inhibitor to the end, minutes | 3.3 / 3.3 / 3.3 | ${[
				pro.winnerInhibitorToEnd.p10,
				pro.winnerInhibitorToEnd.p50,
				pro.winnerInhibitorToEnd.p90,
			]
				.map((v) => (v / 60).toFixed(1))
				.join(" / ")} |`,
			`| Towers per game | 3 / 3 / 3 | ${pro.towers.perGame.p10} / ${pro.towers.perGame.p50} / ${pro.towers.perGame.p90} |`,
			`| Towers of the winner / of the loser (mean) | 2.00 / 1.00 | ${(pro.towers.winner100 / 100).toFixed(2)} / ${(pro.towers.loser100 / 100).toFixed(2)} |`,
			"| Nexus towers per game (mean) | 1.00 | no pro value |",
		]);
	});

	it("gives the K20 margin-2 conversion by span, with a dash for a span without fights", () => {
		const fight = (at: number, converted: boolean) => ({
			margin: 2 as const,
			at,
			converted,
			late: false,
			closed: false,
		});
		const report = formatPaceReport(
			"x",
			games(1, { fights: [fight(600, true), fight(610, false)] }),
		);
		const rows = section(
			report,
			"K20 margin 2 by span of the fight (conversion in 60 s, %)",
		);
		expect(rows[0]).toBe("| From minute | Fights | Sim | Pro |");
		expect(rows[2]).toMatch(/^\| 10 \| 2 \| 50\.0 \| \d+\.\d \|$/);
		expect(rows[3]).toMatch(/^\| \d+ \| 0 \| - \| \d+\.\d \|$/);
	});

	it("lists the team gold only at the marks with 30 games or more", () => {
		const gold = section(text(), "Gold per team (P10 / P50 / P90, sim / pro)");
		const at5 = pro.gold.minutes.find((m) => m.minute === 5)?.team;
		expect(gold).toEqual([
			"| Minute | Games | Sim | Pro |",
			"| --- | --- | --- | --- |",
			`| 5 | 30 | 7900 / 7900 / 8000 | ${at5?.p10} / ${at5?.p50} / ${at5?.p90} |`,
		]);
		const few = section(
			formatPaceReport("x", games(29)),
			"Gold per team (P10 / P50 / P90, sim / pro)",
		);
		expect(few).toHaveLength(2);
		const late = section(
			formatPaceReport(
				"x",
				games(30, {
					pace: { ...pace, gold: [{ minute: 95, blue: 1, red: 1 }] },
				}),
			),
			"Gold per team (P10 / P50 / P90, sim / pro)",
		);
		// No pro value at a mark the pros never reach.
		expect(late[2]).toBe("| 95 | 30 | 1 / 1 / 1 | - |");
	});
});
