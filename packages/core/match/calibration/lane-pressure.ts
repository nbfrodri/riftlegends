import { awayOf } from "../dead-passive";
import { MATCH_CONTESTS, playMatch } from "../loop";
import { gameSecond } from "../player-state";
import type { MatchSetup } from "../state";
import { between } from "./band-math";
import type { BandRow } from "./bands";
import { partsOf } from "./parts";
import { LANE_PRESSURE } from "./pro-bands";
import { probed } from "./probed";
import { scenario } from "./scenarios";

/** The minute K31 reads the mid's gold at: the end of the priority (plan 34). */
const MINUTE = 14;

/** Team `a`'s result in one game: whether it won, its mid's gold and first mid lane. */
function play(setup: MatchSetup) {
	const { state, events, snapshots } = playMatch(setup, MATCH_CONTESTS);
	const side = state.context.blue.team === "a" ? "blue" : "red";
	const gold =
		snapshots[MINUTE]?.players.find((p) => p.player === "a-mid")?.gold ?? 0;
	const first = events.find((e) => e.kind === "lane" && e.zone === "lane-mid");
	const at = first && gameSecond(first.minute, first.second);
	return {
		won: state.winner === side,
		gold,
		// Who won it and at what chance; its gold reads the pressure.
		first: first ? `${first.side} ${first.chance}` : "",
		// A roam before it (E6) may change it, or one still under way, whose
		// roamer has left his lane (#1916): the mid's pressure moves roams.
		roamedBefore: events.some((e) => {
			const away = awayOf(e);
			return away !== undefined && (at === undefined || away.from <= at);
		}),
	};
}

/** What the higher pressure changes in one pair of games. */
interface Pair {
	/** 1 when only its game is won, -1 when only the other is. */
	readonly win: number;
	readonly gold: number;
	/** Whether the first mid lane contest is the same; none after or during a roam. */
	readonly sameFirst: boolean | undefined;
}

/** The pairs of seeds `from` (included) to `to` (excluded). */
export function pairsOf(from: number, to: number, low = 40, high = 80) {
	return Array.from({ length: to - from }, (_, i): Pair => {
		const seed = from + i;
		const base = scenario(0, seed, "control");
		const game = (value: number) =>
			play(probed(base, "mid", "lanePressure", value));
		const lowGame = game(low);
		const highGame = game(high);
		return {
			win: (highGame.won ? 1 : 0) - (lowGame.won ? 1 : 0),
			gold: highGame.gold - lowGame.gold,
			sameFirst:
				lowGame.roamedBefore || highGame.roamedBefore
					? undefined
					: highGame.first === lowGame.first,
		};
	});
}

/** What K31 measures over `pairs`. */
export function lanePressureOf(pairs: readonly Pair[]) {
	const mean = (value: (pair: Pair) => number) =>
		pairs.reduce((sum, pair) => sum + value(pair), 0) / pairs.length;
	return {
		/** Mean gold more team `a`'s mid has at minute 14 with `high`. */
		gold: mean(({ gold }) => gold),
		/** Percentage points more games team `a` wins with `high`. */
		gain: mean(({ win }) => win) * 100,
		/** Pairs with no roam before or during the first mid lane contest in either game. */
		compared: pairs.filter(({ sameFirst }) => sameFirst !== undefined).length,
		/** Of those, pairs whose first mid lane contest had the same winner and chance. */
		sameFirst: pairs.filter(({ sameFirst }) => sameFirst).length,
	};
}

/** K31's wins over `pairs`. */
export const lanePressureRow = (pairs: readonly Pair[]): BandRow =>
	between(
		"K31 the mid with lane pressure 80 instead of 40, pp more games won",
		lanePressureOf(pairs).gain,
		LANE_PRESSURE.min,
		LANE_PRESSURE.max,
	);

/**
 * Paired games of two equal control teams (K31, plan 34 #907): with the same
 * seed, team `a` plays once with its mid's lane pressure at `low` and once at
 * `high`; team `b`'s mid keeps the pool's 60. Team `a` plays blue on even
 * seeds and red on odd ones.
 */
export const lanePressureProbes = (pairs: number, low = 40, high = 80) =>
	lanePressureOf(pairsOf(0, pairs, low, high));

/** The same pairs, in parts of `size` played on first use. */
export const lanePressureParts = (
	pairs: number,
	size: number,
	low = 40,
	high = 80,
) => partsOf(pairs, size, (from, to) => pairsOf(from, to, low, high));
