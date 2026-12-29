import type { SeriesRecord } from "../competition/season-records";
import type { SeasonTeam, Stage } from "../competition/stage-model";
import { SCALE } from "../math/fixed";
import { abs, assertSafeInteger, clamp, roundHalfEven } from "../math/int";

type Points = ReadonlyMap<string, number>;

/** Official seriesRecorded fields plus the stage's play type from the format. */
export interface RankingSeries
	extends Pick<
		SeriesRecord,
		"competition" | "stage" | "day" | "teams" | "score" | "winner"
	> {
	readonly play: Stage["play"]["type"];
	readonly tiebreaker: boolean;
}

interface Change {
	readonly team: string;
	readonly opponent: string;
	readonly competition: string;
	readonly stage: string;
	readonly score: readonly [number, number];
	readonly before: number;
	readonly expected: number;
	readonly k: number;
	readonly m: number;
	readonly change: number;
}

function pointsOf(points: Points, team: string): number {
	const value = points.get(team);
	if (value === undefined) throw new Error(`Missing ranking for ${team}`);
	assertSafeInteger(value);
	return value;
}

/** Legacy content has only the global seed. Space seeds ten points apart around 1500. */
export function initialRanking(
	teams: readonly (SeasonTeam & { readonly rating?: number })[],
) {
	return new Map(
		teams.map(({ id, rank, rating }) => {
			const points = 1500 + (rating ?? 5 * (teams.length + 1 - 2 * rank));
			assertSafeInteger(points);
			return [id, points];
		}),
	);
}

// Rounded Elo expectation at 0, 25, ..., 800. Negative differences use symmetry.
const STEP = 25;
const EXPECTED = [
	5000, 5359, 5715, 6063, 6401, 6725, 7034, 7325, 7597, 7850, 8083, 8296, 8490,
	8666, 8823, 8965, 9091, 9203, 9302, 9390, 9468, 9536, 9595, 9648, 9693, 9733,
	9768, 9799, 9825, 9848, 9868, 9886, 9901,
];

/** The odds of a club `difference` points above its rival, in fixed point. */
export function expectation(difference: number): number {
	const d = abs(clamp(difference, -800, 800));
	// Linear interpolation exceeds G5's one-unit tolerance. Use the nearest
	// three samples and evaluate their parabola with a single rounding.
	const i = clamp(roundHalfEven(d, STEP), 1, EXPECTED.length - 2);
	const left = EXPECTED[i - 1] as number;
	const center = EXPECTED[i] as number;
	const right = EXPECTED[i + 1] as number;
	const x = d - i * STEP;
	const slope = (right - left) * STEP;
	const curvature = right + left - 2 * center;
	const value =
		center + roundHalfEven(x * (slope + x * curvature), 2 * STEP * STEP);
	return difference < 0 ? SCALE - value : value;
}

function stageWeight({ competition, stage, play }: RankingSeries): number {
	if (competition === "worlds") return stage === "knockout" ? 40 : 32;
	if (competition === "first-stand" || competition === "msi") return 32;
	return play === "singleElim" || play === "doubleElim" ? 24 : 16;
}

/** The winner's wins identify the Bo. Only multi-game series can be swept. */
function multiplier(wins: number, losses: number): number {
	if (wins === 1) return SCALE;
	const base = wins === 2 ? 12_500 : 15_000;
	return losses === 0 ? roundHalfEven(base * 12, 10) : base;
}

function seriesChanges(
	points: Points,
	series: RankingSeries,
): [Change, Change] {
	const { teams, score, winner, competition, stage } = series;
	const winnerIndex = teams[0] === winner ? 0 : 1;
	const loserIndex = winnerIndex === 0 ? 1 : 0;
	const loser = teams[loserIndex];
	const wins = score[winnerIndex];
	const losses = score[loserIndex];
	const winnerBefore = pointsOf(points, winner);
	const loserBefore = pointsOf(points, loser);
	const expected = expectation(winnerBefore - loserBefore);
	const k = stageWeight(series);
	const m = multiplier(wins, losses);
	const change = roundHalfEven(k * m * (SCALE - expected), SCALE * SCALE);
	const weights = { competition, stage, k, m };
	return [
		{
			...weights,
			team: winner,
			opponent: loser,
			score: [wins, losses],
			before: winnerBefore,
			expected,
			change,
		},
		{
			...weights,
			team: loser,
			opponent: winner,
			score: [losses, wins],
			before: loserBefore,
			expected: SCALE - expected,
			change: 0 - change,
		},
	];
}

/** Apply facts in log order, returning winner then loser for each series.
 * Both expected and m use SCALE. Scores are relative to the row's team. */
export function rankSeries(initial: Points, series: readonly RankingSeries[]) {
	const points = new Map(initial);
	const changes: Change[] = [];
	for (const played of series) {
		for (const row of seriesChanges(points, played)) {
			const after = row.before + row.change;
			assertSafeInteger(after);
			points.set(row.team, after);
			changes.push(row);
		}
	}
	return { points, changes };
}

/** Retain 3/4 of each gap to the team's league mean, without rounding the mean. */
export function preseasonRanking(teams: readonly SeasonTeam[], points: Points) {
	const leagues = new Map<string, { total: number; count: number }>();
	for (const { id, competition } of teams) {
		const league = leagues.get(competition) ?? { total: 0, count: 0 };
		league.total += pointsOf(points, id);
		assertSafeInteger(league.total);
		league.count++;
		leagues.set(competition, league);
	}
	return teams.map(({ id, competition }) => {
		const league = leagues.get(competition);
		if (!league) throw new Error(`Missing league ${competition}`);
		const { total, count } = league;
		const before = pointsOf(points, id);
		const triple = 3 * before;
		assertSafeInteger(triple);
		const weighted = triple * count;
		assertSafeInteger(weighted);
		return {
			team: id,
			competition,
			before,
			total,
			count,
			points: roundHalfEven(weighted + total, 4 * count),
		};
	});
}

/** Order a snapshot without disturbing the content order or the previous places. */
export function rankingPlaces(
	teams: readonly SeasonTeam[],
	points: Points,
	previous: ReadonlyMap<string, number> = new Map(),
) {
	return teams
		.map(({ id, rank }) => ({
			team: id,
			points: pointsOf(points, id),
			previous: previous.get(id),
			seed: rank,
		}))
		.sort(
			(a, b) =>
				b.points - a.points ||
				(a.previous ?? Number.MAX_SAFE_INTEGER) -
					(b.previous ?? Number.MAX_SAFE_INTEGER) ||
				a.seed - b.seed ||
				(a.team < b.team ? -1 : a.team > b.team ? 1 : 0),
		)
		.map((row, i) => ({ ...row, place: i + 1 }));
}
