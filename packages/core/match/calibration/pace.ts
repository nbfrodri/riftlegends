import type { MatchEvent } from "@rift-legends/contracts";
import { ceilDiv, idiv, max, min, roundHalfEven } from "../../math/int";
import type { MatchState } from "../state";

/** One structure taken: the second of the game and the side that took it. */
type Taken = { readonly second: number; readonly side: "blue" | "red" };

/** What the pace diagnostics read of a game (plan 38, #1114). */
export type PaceGame = {
	readonly winner: "blue" | "red";
	/** Second the game ends. */
	readonly end: number;
	readonly towers: readonly (Taken & { readonly tier: MatchEvent["tier"] })[];
	readonly inhibitors: readonly Taken[];
	/** Gold of each team at every 5-minute mark. */
	readonly gold: readonly {
		readonly minute: number;
		readonly blue: number;
		readonly red: number;
	}[];
};

const MARK = 5;
/** Highest tier of a tower: the ones next to the nexus. */
const NEXUS_TIER = 4;
const secondOf = (e: MatchEvent) => (e.minute - 1) * 60 + e.second;

/** The structures and team gold of one game, from its facts and snapshots. */
export function paceOf(
	state: MatchState,
	events: readonly MatchEvent[],
	snapshots: readonly {
		minute: number;
		blue: { gold: number };
		red: { gold: number };
	}[],
): PaceGame {
	const last = events.at(-1);
	return {
		winner: state.winner === "red" ? "red" : "blue",
		end: last ? secondOf(last) : 0,
		towers: events
			.filter((e) => e.kind === "tower")
			.map((e) => ({
				second: secondOf(e),
				side: e.side,
				tier: e.tier,
			})),
		inhibitors: events
			.filter((e) => e.kind === "inhibitor")
			.map((e) => ({ second: secondOf(e), side: e.side })),
		gold: snapshots
			.filter((s) => s.minute > 0 && s.minute % MARK === 0)
			.map((s) => ({ minute: s.minute, blue: s.blue.gold, red: s.red.gold })),
	};
}

/** Nearest-rank percentile of a sorted list, as the pro pipeline's. */
const nearest = (sorted: readonly number[], percent: number) =>
	sorted.length
		? (sorted[max(0, ceilDiv(percent * sorted.length, 100) - 1)] ?? 0)
		: 0;

/** Games, P10, P50 and P90 of `values`, in any order. */
function spreadOf(values: readonly number[]) {
	const sorted = [...values].sort((a, b) => a - b);
	return {
		games: sorted.length,
		p10: nearest(sorted, 10),
		p50: nearest(sorted, 50),
		p90: nearest(sorted, 90),
	};
}

/** Minutes of a span; the last of `SPANS` is open. */
const SPAN = 5;
const SPANS = 8;
const per100 = (count: number, games: number) =>
	games ? roundHalfEven(count * 100, games) : 0;
const first = (seconds: readonly number[]) =>
	seconds.length ? seconds.reduce(min) : null;

function towerCounts() {
	const all = new Array<number>(SPANS).fill(0);
	const outer = new Array<number>(SPANS).fill(0);
	const inner = new Array<number>(SPANS).fill(0);
	return {
		all,
		outer,
		inner,
		add(index: number, tier: MatchEvent["tier"]) {
			all[index] = (all[index] ?? 0) + 1;
			if (tier === 1) outer[index] = (outer[index] ?? 0) + 1;
			if (tier === 2) inner[index] = (inner[index] ?? 0) + 1;
		},
	};
}

/**
 * The pace of a pool, with the shape of the pro `pace` aggregate of
 * `timelines.json` (#1113) so each figure sits next to its pro value.
 */
export function paceAggregate(games: readonly PaceGame[]) {
	const towers = towerCounts();
	const inhibitors = new Array<number>(SPANS).fill(0);
	const perGame: number[] = [];
	const firstTower: number[] = [];
	const firstInhibitor: number[] = [];
	const winnerToEnd: number[] = [];
	let winnerTowers = 0;
	let loserTowers = 0;
	let nexusTowers = 0;
	const span = (second: number) => min(SPANS - 1, idiv(second, 60 * SPAN));
	for (const game of games) {
		for (const tower of game.towers) {
			towers.add(span(tower.second), tower.tier);
			if (tower.side === game.winner) winnerTowers++;
			else loserTowers++;
			if (tower.tier === NEXUS_TIER) nexusTowers++;
		}
		for (const inhibitor of game.inhibitors)
			inhibitors[span(inhibitor.second)] =
				(inhibitors[span(inhibitor.second)] ?? 0) + 1;
		perGame.push(game.towers.length);
		const tower = first(game.towers.map((t) => t.second));
		if (tower !== null) firstTower.push(tower);
		const inhibitor = first(game.inhibitors.map((i) => i.second));
		if (inhibitor !== null) firstInhibitor.push(inhibitor);
		const winners = first(
			game.inhibitors
				.filter((i) => i.side === game.winner)
				.map((i) => i.second),
		);
		if (winners !== null) winnerToEnd.push(max(0, game.end - winners));
	}
	const marks = [
		...new Set(games.flatMap((g) => g.gold.map((m) => m.minute))),
	].sort((a, b) => a - b);
	return {
		spans: towers.all.map((count, index) => ({
			from: index * SPAN,
			towers100: per100(count, games.length),
			outer100: per100(towers.outer[index] ?? 0, games.length),
			inner100: per100(towers.inner[index] ?? 0, games.length),
			inhibitors100: per100(inhibitors[index] ?? 0, games.length),
		})),
		towers: {
			games: games.length,
			perGame: spreadOf(perGame),
			winner100: per100(winnerTowers, games.length),
			loser100: per100(loserTowers, games.length),
			nexusPer100: per100(nexusTowers, games.length),
		},
		firstTower: spreadOf(firstTower),
		firstInhibitor: spreadOf(firstInhibitor),
		winnerInhibitorToEnd: spreadOf(winnerToEnd),
		gold: marks.map((minute) => {
			const reached = games.flatMap((g) =>
				g.gold.filter((m) => m.minute === minute),
			);
			const { p10, p50, p90 } = spreadOf(
				reached.flatMap((m) => [m.blue, m.red]),
			);
			return { minute, games: reached.length, p10, p50, p90 };
		}),
	};
}
