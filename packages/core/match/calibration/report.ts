import towers from "../../content/real/pro-towers.json";
import timelines from "../../content/real/timelines.json";
import { idiv } from "../../math/int";
import { type BandRow, bandRows, type Game, k20Spans } from "./bands";
import { comebackCounts } from "./comebacks";
import { gameBandRows } from "./game-bands";
import { goldAt15Rows } from "./gold-at-15";
import { killerFit } from "./killer-fit";
import { kindBandRows } from "./kind-bands";
import { paceAggregate } from "./pace";
import { roleBandRows } from "./role-bands";
import { takenRows } from "./taken-bands";
import { varietyLines } from "./variety";
import { varietyBandRows } from "./variety-bands";

const pro = timelines.pace;
const towerGames = Object.values(towers.games).reduce((a, b) => a + b);
const proFalls = (falls = 0) => (falls / towerGames).toFixed(2);
const clock = (seconds: number) =>
	`${idiv(seconds, 60)}:${String(seconds % 60).padStart(2, "0")}`;
const one = (value: number) => (value / 100).toFixed(2);
const table = (head: string[], lines: string[][]) =>
	[head, head.map(() => "---"), ...lines]
		.map((cells) => `| ${cells.join(" | ")} |`)
		.join("\n");
const spreadClock = (s: { p10: number; p50: number; p90: number }) =>
	`${clock(s.p10)} / ${clock(s.p50)} / ${clock(s.p90)}`;
const spreadMinutes = (s: { p10: number; p50: number; p90: number }) =>
	[s.p10, s.p50, s.p90].map((v) => (v / 60).toFixed(1)).join(" / ");

const bandTable = (rows: readonly BandRow[]) =>
	table(
		["Band", "Measured", "Limit", "Holds"],
		rows.map((r) => [r.band, r.measured, r.limit, r.holds ? "yes" : "NO"]),
	);

/** Pentakills of these games: all of them, the ADC's and the support's. */
function pentakills(games: readonly Game[]) {
	const roles = games.flatMap((g) =>
		g.streaks.filter((s) => s.count === 5).map((s) => s.role),
	);
	return [
		roles.length,
		roles.filter((role) => role === "bot").length,
		roles.filter((role) => role === "support").length,
	];
}

/** Every band row of a pool's report: plan 38 §4 and the other pool tests (#1373). */
export function reportBandRows(pool: string, games: readonly Game[]) {
	return [
		...bandRows(games, pool),
		...gameBandRows(pool, games),
		...roleBandRows(games),
		...goldAt15Rows(pool, games),
		...takenRows(pool, games),
		...kindBandRows(pool, games),
		...varietyBandRows(pool, games),
	];
}

/**
 * The report of `pnpm calibrate:match` for one pool: the bands of plan 38 §4,
 * the other bands of the pool tests (#1373) and the pace against the pro
 * (#1114). The same games give the same text.
 */
export function formatPaceReport(pool: string, games: readonly Game[]) {
	const pace = paceAggregate(games.map((g) => g.pace));
	const killers = killerFit(games);
	const { trailed, won } = comebackCounts(games);
	const proSpan = (from: number) => pro.spans.find((s) => s.from === from);
	const proGold = new Map(pro.gold.minutes.map((m) => [m.minute, m]));
	const out = [
		`## Pool ${pool} (${games.length} games)`,
		bandTable(reportBandRows(pool, games)),
		"### Variety of the early game (plan 45, sim / pro)",
		table(
			["Measure", "Sim", "Pro"],
			varietyLines(
				games.map((g) => g.variety),
				timelines.variety,
			),
		),
		"### Towers per 5 min (per game, sim / pro)",
		table(
			["From minute", "Towers", "Pro towers"],
			pace.spans.map(({ from, towers100 }) => [
				String(from),
				one(towers100),
				one(proSpan(from)?.towers100 ?? 0),
			]),
		),
		"### Lane towers per 5 min (per game, sim / pro)",
		table(
			["From minute", "Outer", "Pro outer", "Inner", "Pro inner"],
			pace.spans
				.filter((s) => s.from >= 15)
				.map(({ from, outer100, inner100 }, i) => [
					String(from),
					one(outer100),
					proFalls(towers.laneTowers.outer[i]?.[0]),
					one(inner100),
					proFalls(towers.laneTowers.inner[i]?.[0]),
				]),
		),
		"### Inhibitors per 5 min (per game, sim / pro)",
		table(
			["From minute", "Inhibitors", "Pro inhibitors"],
			pace.spans.map(({ from, inhibitors100 }) => [
				String(from),
				one(inhibitors100),
				one(proSpan(from)?.inhibitors100 ?? 0),
			]),
		),
		"### Pace (P10 / P50 / P90, sim / pro)",
		table(
			["Measure", "Sim", "Pro"],
			[
				[
					"First tower",
					spreadClock(pace.firstTower),
					spreadClock(pro.firstTower),
				],
				[
					"First inhibitor",
					spreadClock(pace.firstInhibitor),
					spreadClock(pro.firstInhibitor),
				],
				[
					"Winner's first inhibitor to the end, minutes",
					spreadMinutes(pace.winnerInhibitorToEnd),
					spreadMinutes(pro.winnerInhibitorToEnd),
				],
				[
					"Towers per game",
					`${pace.towers.perGame.p10} / ${pace.towers.perGame.p50} / ${pace.towers.perGame.p90}`,
					`${pro.towers.perGame.p10} / ${pro.towers.perGame.p50} / ${pro.towers.perGame.p90}`,
				],
				[
					"Towers of the winner / of the loser (mean)",
					`${one(pace.towers.winner100)} / ${one(pace.towers.loser100)}`,
					`${one(pro.towers.winner100)} / ${one(pro.towers.loser100)}`,
				],
				[
					"Nexus towers per game (mean)",
					one(pace.towers.nexusPer100),
					"no pro value",
				],
			],
		),
		"### K20 margin 2 by span of the fight (conversion in 60 s, %)",
		table(
			["From minute", "Fights", "Sim", "Pro"],
			k20Spans(games).map((s) => [
				String(s.from),
				String(s.fights),
				s.fights ? s.converted.toFixed(1) : "-",
				s.pro.toFixed(1),
			]),
		),
		// K18 judges who scores the pentakills on the three blocks together
		// (12,000 games), so each block prints its counts (#1378).
		"### K18 pentakills by role (counts)",
		table(
			["Pentakills", "By the ADC", "By the support"],
			[pentakills(games).map(String)],
		),
		// K4 is judged on the three blocks together too (user, 01-01-2027).
		"### K4 comebacks from 3,000 down at 20 min (counts)",
		table(["Games", "Comebacks"], [[String(trailed), String(won)]]),
		"### Who takes the next kill (sim / pro, and the weights of the fit)",
		table(
			["Measure", "Sim", "Pro", "Weight", "Next weight"],
			[...killers.kills, ...killers.shares].map((l) => [
				l.name,
				l.sim.toFixed(l.pro < 100 ? 2 : 0),
				l.pro.toFixed(l.pro < 100 ? 2 : 0),
				String(l.used),
				l.next.toFixed(0),
			]),
		),
		"### Gold per team (P10 / P50 / P90, sim / pro)",
		table(
			["Minute", "Games", "Sim", "Pro"],
			pace.gold
				.filter((m) => m.games >= 30)
				.map((m) => {
					const p = proGold.get(m.minute);
					return [
						String(m.minute),
						String(m.games),
						`${m.p10} / ${m.p50} / ${m.p90}`,
						p ? `${p.team.p10} / ${p.team.p50} / ${p.team.p90}` : "-",
					];
				}),
		),
	];
	return out.join("\n\n");
}
