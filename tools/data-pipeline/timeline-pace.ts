import type { RealTimelines } from "@rift-legends/contracts/real-timelines";
import { bp, spread } from "./timeline-stats.ts";
import type { GameDigest, Team } from "./timelines.ts";

/** Aggregates of gold and structures; nothing of a single game is kept. */
type Pace = RealTimelines["pace"];

/** A mark is published while at least this many games reach it. */
const minGames = 30;
/** Minutes of each structure span; the last one is open. */
const spanMinutes = 5;
const spanCount = 8;

const first = (list: number[]) => (list.length ? Math.min(...list) : null);
const per100 = (count: number, games: number) =>
	games ? Math.round((count * 100) / games) : 0;

/** The three spreads of a mark: both teams, the winner and the loser. */
function goldSpreads(
	games: readonly { winner: Team; gold: [number, number] }[],
) {
	const pick = (side: "winner" | "loser") =>
		games.map(({ winner, gold }) =>
			(side === "winner") === (winner === 100) ? gold[0] : gold[1],
		);
	const quantiles = (values: number[]) => {
		const { p10, p50, p90 } = spread(values);
		return { p10, p50, p90 };
	};
	return {
		games: games.length,
		team: quantiles(games.flatMap(({ gold }) => gold)),
		winner: quantiles(pick("winner")),
		loser: quantiles(pick("loser")),
	};
}

/** Gold behind and minute of K4's comebacks. */
const comebackGold = 3000;
const comebackMinute = 20;

/** K4: games with the teams 3,000 or more of total gold apart at 20:00, and how many the one behind wins. */
function comebacksOf(games: readonly GameDigest[]): Pace["comebacks"] {
	const behind = games.flatMap(({ winner, gold5 }) => {
		const [blue, red] = gold5[comebackMinute / spanMinutes - 1] ?? [0, 0];
		return Math.abs(blue - red) >= comebackGold
			? [{ winner, trailing: blue < red ? 100 : 200 }]
			: [];
	});
	const won = behind.filter((g) => g.winner === g.trailing).length;
	return { games: behind.length, won, wonBp: bp(won, behind.length) };
}

/**
 * Team gold every 5 minutes and at the end, structures per 5-minute span,
 * towers per game, and the first tower and inhibitor (plan 38, #1113).
 */
export function paceAggregate(games: readonly GameDigest[]): Pace {
	const minutes: Pace["gold"]["minutes"] = [];
	for (let mark = 1; ; mark++) {
		const reached = games.flatMap(({ winner, gold5 }) =>
			gold5[mark - 1]
				? [{ winner, gold: gold5[mark - 1] as [number, number] }]
				: [],
		);
		if (reached.length < minGames) break;
		minutes.push({ minute: mark * spanMinutes, ...goldSpreads(reached) });
	}
	const ended = games.flatMap(({ winner, goldEnd }) =>
		goldEnd ? [{ winner, gold: goldEnd }] : [],
	);

	const towers = new Array<number>(spanCount).fill(0);
	const inhibitors = new Array<number>(spanCount).fill(0);
	const perGame: number[] = [];
	const firstTower: number[] = [];
	const firstInhibitor: number[] = [];
	const winnerToEnd: number[] = [];
	let winnerTowers = 0;
	let loserTowers = 0;
	function countStructures(objectives: GameDigest["objectives"], winner: Team) {
		let count = 0;
		for (const [second, kind, team] of objectives) {
			if (kind !== "tower" && kind !== "inhibitor") continue;
			const span = Math.min(
				spanCount - 1,
				Math.floor(second / 60 / spanMinutes),
			);
			if (kind === "tower") {
				towers[span] = (towers[span] ?? 0) + 1;
				count++;
				winnerTowers += Number(team === winner);
				loserTowers += Number(team !== winner);
			} else inhibitors[span] = (inhibitors[span] ?? 0) + 1;
		}
		return count;
	}

	for (const { objectives, winner, end } of games) {
		perGame.push(countStructures(objectives, winner));
		const seconds = (kind: string, team?: Team) =>
			objectives.flatMap(([second, k, taker]) =>
				k === kind && (!team || taker === team) ? [second] : [],
			);
		const tower = first(seconds("tower"));
		if (tower !== null) firstTower.push(tower);
		const inhibitor = first(seconds("inhibitor"));
		if (inhibitor !== null) firstInhibitor.push(inhibitor);
		const winners = first(seconds("inhibitor", winner));
		if (winners !== null) winnerToEnd.push(Math.max(0, end - winners));
	}
	return {
		gold: {
			minutes,
			end: goldSpreads(ended),
		},
		spans: towers.map((count, index) => ({
			from: index * spanMinutes,
			towers100: per100(count, games.length),
			inhibitors100: per100(inhibitors[index] as number, games.length),
		})),
		towers: {
			games: games.length,
			perGame: spread(perGame),
			winner100: per100(winnerTowers, games.length),
			loser100: per100(loserTowers, games.length),
		},
		firstTower: spread(firstTower),
		firstInhibitor: spread(firstInhibitor),
		winnerInhibitorToEnd: spread(winnerToEnd),
		comebacks: comebacksOf(games),
	};
}
