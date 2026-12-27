import { ROLES, type Role } from "@rift-legends/contracts";
import timelines from "../../content/real/timelines.json";
import { at, f, gap, rate } from "./band-math";
import { baseTowerRow } from "./base-towers";
import { buffedInhibitorRow } from "./buffed-inhibitors";
import { levelRows } from "./levels";
import {
	COMEBACKS,
	CS_PER_MINUTE,
	FAVOURITE,
	K20_MARGIN2_SPANS,
	PRO_GOLD,
	proShares,
} from "./pro-bands";
import type { sample } from "./scenarios";

/** One game of a sample. */
export type Game = ReturnType<typeof sample>[number];

/** A band with what the sample measured, its limit and whether it holds. */
export type BandRow = {
	readonly band: string;
	readonly measured: string;
	readonly limit: string;
	readonly holds: boolean;
};

const row = (
	band: string,
	value: number,
	limit: string,
	holds: boolean,
	digits = 1,
): BandRow => ({ band, measured: f(value, digits), limit, holds });

/** K20 conversion by margin, in %, over the fights of a sample. */
export function k20Margins(games: readonly Game[]) {
	const fights = games.flatMap((g) => g.fights);
	return timelines.bands.k20.map((band, i) => {
		const own = fights.filter((fight) => fight.margin === i + 1);
		return {
			margin: band.margin,
			fights: own.length,
			converted: rate(own, (fight) => fight.converted) * 100,
			pro: band.bp / 100,
		};
	});
}

/** K1 on games of a favourite: blue, with 10 more points in every attribute. */
export function favouriteRow(
	pool: string,
	games: readonly Pick<Game, "winner">[],
): BandRow {
	const won = rate(games, (g) => g.winner === "blue") * 100;
	const { min } = FAVOURITE;
	const max = pool === "real" ? FAVOURITE.realMax : FAVOURITE.max;
	return row(
		`K1 the side with +10 in ${pool}, % of games won`,
		won,
		`${min} to ${max}`,
		won >= min && won <= max,
	);
}

/**
 * The bands of plan 38 §4 (K2, K4, K6, K11, K16, K19, K20, K21), K35's soul
 * and elder, K41 and K42 on a sample. K11 and K35 are real-pool tests, so a
 * named pool other than `real` leaves them out.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function bandRows(games: readonly Game[], pool?: string): BandRow[] {
	const realPool = pool === undefined || pool === "real";
	const rows: BandRow[] = [];
	const minutes = games.map((g) => g.minutes);
	const median = at(minutes, 0.5);
	rows.push(
		row("K2 median minutes", median, "28 to 34", median >= 28 && median <= 34),
		row(
			"K2 P5 minutes",
			at(minutes, 0.05),
			"at least 22",
			at(minutes, 0.05) >= 22,
		),
		row(
			"K2 P95 minutes",
			at(minutes, 0.95),
			"at most 45",
			at(minutes, 0.95) <= 45,
		),
	);

	const behind = games.filter(
		(g) => gap(g.goldAt20.blue, g.goldAt20.red) >= 3000,
	);
	const comebacks =
		rate(
			behind,
			(g) => g.goldAt20.blue < g.goldAt20.red === (g.winner === "blue"),
		) * 100;
	rows.push(
		row(
			`K4 comebacks from 3,000 down at 20 min, % of ${behind.length} games`,
			comebacks,
			`${COMEBACKS.min} to ${COMEBACKS.max}`,
			comebacks >= COMEBACKS.min && comebacks <= COMEBACKS.max,
		),
	);

	const teams = games.flatMap((g) => g.teams).filter((t) => t.kills > 0);
	const share = (role: Role, assists: boolean) => {
		const list = teams.map(
			(t) =>
				((t.line[role].kills + (assists ? t.line[role].assists : 0)) /
					t.kills) *
				100,
		);
		return [
			list.reduce((a, b) => a + b, 0) / (list.length || 1),
			at(list, 0.1),
			at(list, 0.9),
		] as const;
	};
	const pros = proShares(pool);
	for (const role of ROLES) {
		const edge = role === "jungle" ? 7.5 : 6.5;
		for (const [name, assists, pro, mean, tail] of [
			["kill share", false, pros.killShare, 3.5, edge],
			["participation", true, pros.participation, 6, 9],
		] as const) {
			const got = share(role, assists);
			const gaps = got.map((value, i) => gap(value, pro[role][i] ?? 0));
			const limits = [mean, tail, tail];
			rows.push({
				band: `K6 ${role} ${name} gap (mean, P10, P90), pp`,
				measured: gaps.map((g) => f(g)).join(" / "),
				limit: `at most ${limits.join(" / ")}`,
				holds: gaps.every((g, i) => g <= (limits[i] ?? 0)),
			});
		}
	}
	const kills = teams.reduce((sum, t) => sum + t.kills, 0);
	const assists = teams.reduce(
		(sum, t) => sum + ROLES.reduce((n, r) => n + t.line[r].assists, 0),
		0,
	);
	rows.push(
		row(
			"K6 assists per kill",
			assists / (kills || 1),
			"2.0 to 2.6",
			assists / (kills || 1) >= 2 && assists / (kills || 1) <= 2.6,
			2,
		),
	);

	const towers = at(
		games.map((g) => g.towers),
		0.5,
	);
	if (realPool)
		rows.push(
			row(
				"K11 towers per game, median",
				towers,
				"8 to 15",
				towers >= 8 && towers <= 15,
			),
		);

	const long = games.filter((g) => g.minutes >= 30 && g.minutes <= 34);
	const lead = (g: Game) =>
		g.finalGold[g.winner] - g.finalGold[g.winner === "blue" ? "red" : "blue"];
	const total = at(
		long.map((g) => g.finalGold.blue + g.finalGold.red),
		0.5,
	);
	const longLeads = long.map(lead);
	const behindWinners = rate(games, (g) => lead(g) < 0) * 100;
	rows.push(
		row(
			`K16 total gold at 30 to 34 min, median of ${long.length} games`,
			total,
			`${f(PRO_GOLD.total[1] * 0.9, 0)} to ${f(PRO_GOLD.total[1] * 1.1, 0)}`,
			total >= PRO_GOLD.total[1] * 0.9 && total <= PRO_GOLD.total[1] * 1.1,
			0,
		),
		row(
			"K16 winner's lead, median",
			at(longLeads, 0.5),
			"7500 to 13000",
			at(longLeads, 0.5) >= 7500 && at(longLeads, 0.5) <= 13_000,
			0,
		),
		row(
			"K16 winner's lead, P90",
			at(longLeads, 0.9),
			"at most 20000",
			at(longLeads, 0.9) <= 20_000,
			0,
		),
		row(
			"K16 winner's lead, P10",
			at(longLeads, 0.1),
			"at least 2000",
			at(longLeads, 0.1) >= 2000,
			0,
		),
		row(
			"K16 winners behind in gold, %",
			behindWinners,
			"at most 5",
			behindWinners <= 5,
		),
	);

	const takes = games.flatMap((g) => g.takes);
	for (const kind of ["baron", "inhibitor", "tower"] as const) {
		const own = takes.filter((t) => t.kind === kind);
		const fewer = rate(own, (t) => t.ours < t.theirs) * 100;
		const more = rate(own, (t) => t.ours > t.theirs) * 100;
		const pro = timelines.bands.k19[kind].moreBp / 100;
		rows.push(
			row(
				`K19 ${kind}: taken with fewer up, %`,
				fewer,
				"at most 10",
				fewer <= 10,
			),
			{
				band: `K19 ${kind}: taken with more up, % (pro ${f(pro)})`,
				measured: f(more),
				limit: "pro within 10 pp",
				holds: gap(more, pro) <= 10,
			},
		);
	}

	if (realPool) rows.push(buffedInhibitorRow(games), baseTowerRow(games));

	for (const m of k20Margins(games)) {
		rows.push({
			band: `K20 margin ${m.margin}, % of ${m.fights} fights (pro ${f(m.pro)})`,
			measured: f(m.converted),
			limit: "pro within 10 pp",
			holds: gap(m.converted, m.pro) <= 10,
		});
	}

	const late = games.flatMap((g) => g.fights).filter((x) => x.late);
	const closed = rate(late, (x) => x.closed) * 100;
	const dead = rate(games, (g) => g.deadAtEnd >= 3) * 100;
	const k21 = timelines.bands.k21;
	rows.push(
		{
			band: `K21 closing after a late ace, % of ${late.length} fights (pro ${f(k21.lateFights.bp / 100)})`,
			measured: f(closed),
			limit: "pro within 12 pp",
			holds: gap(closed, k21.lateFights.bp / 100) <= 12,
		},
		{
			band: `K21 loser with 3+ dead at the end, % (pro ${f(k21.nexus.bp / 100)})`,
			measured: f(dead),
			limit: "pro within 10 pp",
			holds: gap(dead, k21.nexus.bp / 100) <= 10,
		},
	);
	const k35 = timelines.bands.k35;
	for (const kind of realPool ? (["soul", "elder"] as const) : []) {
		const share = rate(games, (g) => g.objectives[kind]) * 100;
		rows.push({
			band: `K35 games with ${kind === "soul" ? "a soul" : "an elder"}, % (pro ${f(k35[kind].bp / 100)})`,
			measured: f(share),
			limit: "pro within 8 pp",
			holds: gap(share, k35[kind].bp / 100) <= 8,
		});
	}
	const lines = games.flatMap((g) => g.teams);
	for (const role of ROLES) {
		const values = lines.map((t) => t.line[role].csPerMinute);
		const mean = values.reduce((a, b) => a + b, 0) / (values.length || 1);
		const [pro, p10, p90] = CS_PER_MINUTE[role];
		const got = [mean, at(values, 0.1), at(values, 0.9)];
		rows.push({
			band: `K42 ${role} CS per minute (mean, P10, P90; pro ${pro})`,
			measured: got.map((v) => f(v, 2)).join(" / "),
			limit: `mean within 5 %, ${p10} to ${p90}`,
			holds:
				gap(mean, pro) / pro <= 0.05 &&
				(got[1] ?? 0) >= p10 &&
				(got[2] ?? 0) <= p90,
		});
	}
	for (const level of levelRows(games)) {
		rows.push({
			band: `K41 ${level.role} level at ${level.minute} min (pro ${level.pro})`,
			measured: String(level.sim),
			limit: "pro within 1",
			holds: gap(level.sim, level.pro) <= 1,
		});
	}
	return rows;
}

/** K20 margin 2 in % by span of the fight, from 10 minutes: `[from, %, fights]`. */
export function k20Spans(games: readonly Game[]) {
	const fights = games.flatMap((g) => g.fights).filter((x) => x.margin === 2);
	return K20_MARGIN2_SPANS.map(([from, pro], i) => {
		const to = K20_MARGIN2_SPANS[i + 1]?.[0] ?? Number.POSITIVE_INFINITY;
		const own = fights.filter((x) => x.at >= from * 60 && x.at < to * 60);
		return {
			from,
			fights: own.length,
			converted: rate(own, (x) => x.converted) * 100,
			pro,
		};
	});
}
