import timelines from "../../content/real/timelines.json";
import {
	at,
	atLeast,
	between,
	f,
	fs,
	gap,
	mean,
	near,
	rate,
} from "./band-math";
import type { BandRow, Game } from "./bands";
import { paceAggregate } from "./pace";
import { PIT_SIDE_PRO } from "./pro-bands";
import { PITS, sideEdge } from "./sides";

// The game bands of `calibration.test.ts` that only the tests judged before
// #1373: same measures and limits, one row per band.

const minutes = (seconds: number) => seconds / 60;

/** K5, K43, K3 and K18: who wins, the side of the pits, kills and multikills. */
function outcomeRows(games: readonly Game[]): BandRow[] {
	const edge = sideEdge(games);
	const withStreak = (count: number) =>
		rate(games, (g) => g.streaks.some((s) => s.count === count)) * 100;
	const [triples, quadras, pentas] = [3, 4, 5].map(withStreak) as [
		number,
		number,
		number,
	];
	return [
		between(
			"K5 blue wins, %",
			rate(games, (g) => g.winner === "blue") * 100,
			50,
			54,
		),
		...PITS.map((pit) =>
			near(
				`K43 blue edge at the ${pit}, pp (pro ${PIT_SIDE_PRO[pit]})`,
				edge[pit],
				PIT_SIDE_PRO[pit],
				"pro within 4 pp",
				4,
			),
		),
		between(
			"K3 kills per game, median",
			at(
				games.map((g) => g.kills),
				0.5,
			),
			15,
			30,
		),
		between("K18 games with a pentakill, %", pentas, 1.2, 3, 2),
		{
			band: "K18 games with a triple / quadra / pentakill, %",
			measured: fs([triples, quadras, pentas], 2),
			limit: "triples over quadras, quadras at least pentas",
			holds: triples > quadras && quadras >= pentas,
		},
	];
}

/** K23–K27: the special plays against the pro timelines (#508). */
function playRows(games: readonly Game[]): BandRow[] {
	const plays = games.map((g) => g.plays);
	const share = (test: (p: Game["plays"]) => boolean) =>
		rate(plays, test) * 100;
	const perGame = (value: (p: Game["plays"]) => number) =>
		mean(plays.map(value));
	const firstBlood = plays.map((p) => p.firstBloodMinute ?? 99);
	return [
		between(
			"K23 first blood median minute (pro 4.5)",
			at(firstBlood, 0.5),
			3.5,
			5.5,
		),
		atLeast("K23 first blood P90 minute (pro 8.8)", at(firstBlood, 0.9), 6.5),
		between(
			"K23 assisted first bloods, % (pro 89)",
			share((p) => p.firstBloodAssisted),
			80,
			95,
		),
		between(
			"K24 unassisted top or mid kills per game (pro 1.19)",
			perGame((p) => p.soloKills),
			0.9,
			1.5,
			2,
		),
		between(
			"K25 shutdowns per game (pro 4.6)",
			perGame((p) => p.shutdowns),
			3.5,
			5.5,
			2,
		),
		atLeast(
			"K25 games with a shutdown, % (pro 97)",
			share((p) => p.shutdowns > 0),
			90,
		),
		between(
			"K26 aces per game (pro 0.94)",
			perGame((p) => p.aces),
			0.7,
			1.2,
			2,
		),
		between(
			"K26 games with an ace, % (pro 68)",
			share((p) => p.aces > 0),
			55,
			80,
		),
		between(
			"K27 games with a streak of 5 or more, % (pro 84)",
			share((p) => p.topSpree >= 5),
			75,
			90,
		),
		between(
			"K27 games with a streak of 7 or more, % (pro 43)",
			share((p) => p.topSpree >= 7),
			33,
			50,
		),
	];
}

/** K22 death time against the pro P10, P50 and P90 (#528). */
function deathTimeRow(games: readonly Game[]): BandRow {
	const k22 = timelines.bands.k22;
	const deaths = games.flatMap((g) => g.deaths);
	const got = [at(deaths, 0.1), at(deaths, 0.5), at(deaths, 0.9)];
	return {
		band: `K22 death time P10 / P50 / P90, s (pro ${k22.p10} / ${k22.p50} / ${k22.p90})`,
		measured: fs(got, 0),
		limit: "P50 within 5 s of the pro, P10 and P90 within 8 s",
		holds:
			gap(got[1] ?? 0, k22.p50) <= 5 &&
			gap(got[0] ?? 0, k22.p10) <= 8 &&
			gap(got[2] ?? 0, k22.p90) <= 8,
	};
}

/** K11's dragons, K35's timings, K39 and K40: the tests judge them on the real pool only. */
function timingRows(games: readonly Game[]): BandRow[] {
	const k35 = timelines.bands.k35;
	const pro = timelines.pace;
	const pace = paceAggregate(games.map((g) => g.pace));
	const timings = [
		["firstDragon", "first dragon", [2, 1, 2]],
		["firstBaron", "first baron", [2, 1, 2]],
	] as const;
	return [
		between(
			"K11 dragons per game, median",
			at(
				games.map((g) => g.dragons),
				0.5,
			),
			3,
			6,
		),
		...timings.flatMap(([kind, name, limits]) => {
			const times = games.flatMap((g) => g.objectives[kind] ?? []);
			return (["p10", "p50", "p90"] as const).map((p, i) =>
				near(
					`K35 ${name} ${p.toUpperCase()}, minutes (pro ${f(minutes(k35[kind][p]))})`,
					minutes(at(times, Number(p.slice(1)) / 100)),
					minutes(k35[kind][p]),
					`pro within ${limits[i]} min`,
					limits[i] ?? 0,
				),
			);
		}),
		near(
			`K39 first tower P50, minutes (pro ${f(minutes(pro.firstTower.p50))})`,
			minutes(pace.firstTower.p50),
			minutes(pro.firstTower.p50),
			"pro within 2 min",
			2,
		),
		{
			band: "K40 winner's first inhibitor to the end, P50 minutes",
			measured: f(minutes(pace.winnerInhibitorToEnd.p50)),
			limit: "at most 2",
			holds: pace.winnerInhibitorToEnd.p50 <= 120,
		},
	];
}

/** The game bands of the pool tests that `bandRows` does not measure (#1373). */
export function gameBandRows(pool: string, games: readonly Game[]): BandRow[] {
	return [
		...outcomeRows(games),
		...playRows(games),
		deathTimeRow(games),
		...(pool === "real" ? timingRows(games) : []),
	];
}
