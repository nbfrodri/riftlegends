import plays from "../../content/real/pro-plays.json";
import { clamp } from "../../math/int";
import { int, weighted } from "../../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import type { MatchState } from "../state";

/** The longest gap between the kills of a rampage: a multikill keeps its chain. */
const STREAK_GAP = 10;

/** First, between the loser's and last: the place of the winner's deaths. */
const FIRST = 0;
const INTERLEAVED = 1;
const LAST = 2;

export interface FightPace {
	/** Each death of the fight in order: `true` when it is one of the winner's. */
	readonly winnerDies: readonly boolean[];
	/** Seconds since the opening death of each death, in the same order. */
	readonly times: readonly number[];
}

/** Every order of `lost` winner's deaths among `size` that is not first or last. */
function interleavings(size: number, lost: number, ace: boolean) {
	const out: boolean[][] = [];
	for (let mask = 0; mask < 1 << size; mask++) {
		const order = Array.from(
			{ length: size },
			(_, index) => ((mask >> index) & 1) === 1,
		);
		const dying = order.filter(Boolean).length;
		const first = order.lastIndexOf(true) < order.indexOf(false);
		const last = order.lastIndexOf(false) < order.indexOf(true);
		// After an ace nobody of the loser is left to kill the winner's.
		if (dying === lost && !first && !last && !(ace && order.at(-1))) {
			out.push(order);
		}
	}
	return out;
}

/** The winner's `lost` deaths first, then the loser's `won`. */
function winnerFirst(won: number, lost: number) {
	return [
		...Array.from({ length: lost }, () => true),
		...Array.from({ length: won }, () => false),
	];
}

/** The order of the deaths: the pros' share by the loser's deaths (#1467). */
function orderOf(
	state: MatchState,
	won: number,
	lost: number,
	second: number,
	ace: boolean,
): boolean[] {
	const first = winnerFirst(won, lost);
	if (lost === 0) return first;
	const { seed, game } = state.context;
	const rng = createRng(
		deriveSeed(
			seed,
			SCOPES.match,
			game,
			state.minute,
			CONTEST_IDS.fightOrder,
			second,
		),
	);
	const mixed = interleavings(won + lost, lost, ace);
	const row = plays.deathOrder[clamp(won, 2, 4) - 2] as number[];
	const weights = row.map((count, place) =>
		(place === INTERLEAVED && mixed.length === 0) || (place === LAST && ace)
			? 0
			: count,
	);
	const place = weighted(rng, weights);
	if (place === FIRST) return first;
	if (place === LAST) return [...first.slice(lost), ...first.slice(0, lost)];
	return mixed[int(rng, 0, mixed.length - 1)] as boolean[];
}

/**
 * The order and seconds of a fight's deaths, `won` by the winner and `lost`
 * by him, from the pros (#1467): the winner's deaths come first, between the
 * loser's or last as often as with them, and each death follows the one
 * before by the pros' seconds. Their own streams: placing the deaths never
 * moves the resolution or attribution draws. A rampage keeps its kills
 * together, after the winner's deaths and at most 10 s apart. After an ace
 * (`ace`), nobody of the loser is left to kill. `id` is the contest's: two at
 * the same second have seconds of their own (#2073).
 */
export function fightPace(
	state: MatchState,
	won: number,
	lost: number,
	second: number,
	{ streak, ace, id }: { streak: boolean; ace: boolean; id: number },
): FightPace {
	const winnerDies = streak
		? winnerFirst(won, lost)
		: orderOf(state, won, lost, second, ace);
	const { seed, game } = state.context;
	const rng = createRng(
		deriveSeed(seed, SCOPES.matchFightTiming, game, state.minute, id, second),
	);
	const gaps = streak
		? plays.deathGaps.slice(0, STREAK_GAP + 1)
		: plays.deathGaps;
	let at = 0;
	const times = winnerDies.map((_, index) => {
		if (index > 0) at += weighted(rng, gaps);
		return at;
	});
	return { winnerDies, times };
}
