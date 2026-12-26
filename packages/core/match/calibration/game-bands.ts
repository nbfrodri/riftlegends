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
	percentRow,
	rate,
} from "./band-math";
import { type BandRow, type Game, k20Margins } from "./bands";
import { baronsPerGame, proBarons, proSameTeam, sameTeamShare } from "./barons";
import { paceAggregate } from "./pace";
import { ACES, PIT_SIDE_PRO, SHUTDOWNS, SNOWBALL, STREAKS } from "./pro-bands";
import { PITS, sideEdge } from "./sides";
import { snowball } from "./snowball";

// The game bands of `calibration.test.ts` that only the tests judged before
// #1373: same measures and limits, one row per band.

const minutes = (seconds: number) => seconds / 60;

/** K5, K43, K3 and K18: who wins, the side of the pits, kills and multikills. */
function outcomeRows(games: readonly Game[]): BandRow[] {
	const edge = sideEdge(games);
	const withStreak = (count: number) =>
		rate(games, (g) => g.streaks.some((s) => s.count === count));
	const [triples, quadras, pentas] = [3, 4, 5].map(withStreak) as [
		number,
		number,
		number,
	];
	return [
		percentRow(
			"K5 blue wins, %",
			rate(games, (g) => g.winner === "blue"),
			{ min: 0.5, max: 0.54 },
			"50 to 54",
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
		percentRow(
			"K18 games with a pentakill, %",
			pentas,
			{ min: 0.012, max: 0.03 },
			"1.2 to 3",
			2,
		),
		{
			band: "K18 games with a triple / quadra / pentakill, %",
			measured: fs(
				[triples, quadras, pentas].map((share) => share * 100),
				2,
			),
			limit: "triples over quadras, quadras at least pentas",
			holds: triples > quadras && quadras >= pentas,
		},
	];
}

/** A share of the games against its band, with the pros' and the limits in %. */
const shareRow = (
	name: string,
	value: number,
	{ pro, min, max }: { pro: number; min: number; max: number },
) =>
	percentRow(
		`${name}, % (pro ${f(pro * 100)})`,
		value,
		{ min, max },
		`${f(min * 100)} to ${f(max * 100)}`,
	);

/** K23–K27: the special plays against the pro timelines (#508). */
function playRows(games: readonly Game[]): BandRow[] {
	const plays = games.map((g) => g.plays);
	const share = (test: (p: Game["plays"]) => boolean) => rate(plays, test);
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
		percentRow(
			"K23 assisted first bloods, % (pro 89)",
			share((p) => p.firstBloodAssisted),
			{ min: 0.8, max: 0.95 },
			"80 to 95",
		),
		between(
			"K24 unassisted top or mid kills per game (pro 1.08)",
			perGame((p) => p.unassisted),
			0.9,
			1.5,
			2,
		),
		between(
			`K25 shutdowns per game (pro ${SHUTDOWNS.perGame.pro.toFixed(2)})`,
			perGame((p) => p.shutdowns),
			SHUTDOWNS.perGame.min,
			SHUTDOWNS.perGame.max,
			2,
		),
		percentRow(
			`K25 games with a shutdown, % (pro ${f(SHUTDOWNS.games.pro * 100)})`,
			share((p) => p.shutdowns > 0),
			{ min: SHUTDOWNS.games.min },
			`at least ${f(SHUTDOWNS.games.min * 100)}`,
		),
		between(
			`K26 aces per game (pro ${ACES.perGame.pro.toFixed(2)})`,
			perGame((p) => p.aces),
			ACES.perGame.min,
			ACES.perGame.max,
			2,
		),
		shareRow(
			"K26 games with an ace",
			share((p) => p.aces > 0),
			ACES.games,
		),
		shareRow(
			"K27 games with a streak of 5 or more",
			share((p) => p.topSpree >= 5),
			STREAKS.five,
		),
		shareRow(
			"K27 games with a streak of 7 or more",
			share((p) => p.topSpree >= 7),
			STREAKS.seven,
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

/** K20: each margin has more than 500 fights and converts more than the one below. */
function k20OrderRow(games: readonly Game[]): BandRow {
	const margins = k20Margins(games);
	const growing = margins.every(
		(m, i) => i === 0 || (margins[i - 1]?.converted ?? 0) < m.converted,
	);
	return {
		band: "K20 fights by margin and their conversion",
		measured: `${margins.map((m) => m.fights).join(" / ")} fights, ${fs(margins.map((m) => m.converted))} %`,
		limit: "over 500 fights each, conversion growing with the margin",
		holds: growing && margins.every((m) => m.fights > 500),
	};
}

/** K11's dragons, K35's timings, K39 and K40: the tests judge them on the real pool only. */
function timingRows(games: readonly Game[]): BandRow[] {
	const k35 = timelines.bands.k35;
	const pro = timelines.pace;
	const pace = paceAggregate(games.map((g) => g.pace));
	const barons = baronsPerGame(games);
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
			return (["p10", "p50", "p90"] as const).map((p, i) => {
				const got = at(times, Number(p.slice(1)) / 100);
				const limit = limits[i] ?? 0;
				return {
					band: `K35 ${name} ${p.toUpperCase()}, minutes (pro ${f(minutes(k35[kind][p]))})`,
					measured: f(minutes(got)),
					limit: `pro within ${limit} min`,
					holds: gap(got, k35[kind][p]) / 60 <= limit,
				};
			});
		}),
		near(
			`K35 barons per game (pro ${proBarons.mean.toFixed(2)})`,
			barons.mean,
			proBarons.mean,
			"pro within 0.15",
			0.15,
			2,
		),
		near(
			`K35 games with 2 or more barons, % (pro ${f(proBarons.many * 100)})`,
			barons.many * 100,
			proBarons.many * 100,
			"pro within 5 pp",
			5,
		),
		near(
			`K35 second baron for the team of the first, % (pro ${f(proSameTeam.share * 100)})`,
			sameTeamShare(games) * 100,
			proSameTeam.share * 100,
			`pro within ${f(proSameTeam.margin * 100)} pp`,
			proSameTeam.margin * 100,
		),
		{
			band: `K39 first tower P50, minutes (pro ${f(minutes(pro.firstTower.p50))})`,
			measured: f(minutes(pace.firstTower.p50)),
			limit: "pro within 2 min",
			holds: gap(pace.firstTower.p50, pro.firstTower.p50) <= 120,
		},
		{
			band: "K40 winner's first inhibitor to the end, P50 minutes",
			measured: f(minutes(pace.winnerInhibitorToEnd.p50)),
			limit: "at most 2",
			holds: pace.winnerInhibitorToEnd.p50 <= 120,
		},
	];
}

/** K74: what a lead of 3,000 to 5,000 at minute 20 becomes, on the real pool only. */
function snowballRows(games: readonly Game[]): BandRow[] {
	const lead = snowball(games);
	const { win, added } = SNOWBALL;
	return [
		shareRow("K74 wins from 3,000 to 5,000 ahead at 20 min", lead.win, win),
		between(
			`K74 gold added from 20 to 25 min by that lead (pro ${added.pro})`,
			lead.added,
			added.min,
			added.max,
			0,
		),
	];
}

/** The game bands of the pool tests that `bandRows` does not measure (#1373). */
export function gameBandRows(pool: string, games: readonly Game[]): BandRow[] {
	return [
		...outcomeRows(games),
		...playRows(games),
		deathTimeRow(games),
		k20OrderRow(games),
		...(pool === "real" ? [...timingRows(games), ...snowballRows(games)] : []),
	];
}
