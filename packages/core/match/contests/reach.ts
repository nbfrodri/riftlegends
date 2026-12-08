import type { Side } from "@rift-legends/contracts";
import { upAt } from "../presence";
import { inhibitorDown, LANES, type MatchState, other } from "../state";

/**
 * How far a push or a window of `side` can go at a second of the game,
 * from the defenders the rival has up (plan 38, #1115).
 */
export interface Reach {
	/** The game can end: the nexus towers and the nexus are open (E6). */
	readonly closing: boolean;
	/** The inhibitor can fall: the rival is nearly beaten or already has one down (E8). */
	readonly pressing: boolean;
}

/** A reach that stops at the towers of the lanes. */
export const SHORT: Reach = { closing: false, pressing: false };

/** A reach with nothing left to stop it. */
const OPEN: Reach = { closing: true, pressing: true };

/**
 * Inhibitors down that put super minions in enough lanes to end the game
 * without anyone fighting: the defenders cannot clear them all (E9, #1133).
 */
export const SUPER_MINIONS_FROM = 2;

/** Whether `loser` has the inhibitors down at `at` that bring the super minions. */
export function superMinions(
	loser: Pick<MatchState["blue"], "inhibitors">,
	at: number,
) {
	return (
		LANES.filter((lane) => loser.inhibitors[lane] > at).length >=
		SUPER_MINIONS_FROM
	);
}

/**
 * The reach of `side` at second `at`: from the 21st minute on, it closes
 * against `closeWithUp` defenders up and takes a first inhibitor against one
 * more; with one down already, the base is open and the rest fall as they come.
 * A tower of the nexus, in three minutes back, and an inhibitor, in five,
 * are worth nothing to a team that cannot press on. A baron or an elder gives
 * no defender more: the games it ended with defenders up were not the ones the
 * pros end (K21, #1133).
 */
export function reach(state: MatchState, side: Side, at: number): Reach {
	if (state.minute < state.context.rules.conversion.nexusFrom) return SHORT;
	const rival = other(side);
	const defenders = upAt(state, at)[rival].length;
	const { closeWithUp } = state.context.rules.conversion;
	return {
		closing: defenders <= closeWithUp,
		pressing: defenders <= closeWithUp + 1 || inhibitorDown(state[rival], at),
	};
}

/**
 * The reach of a push of `side` at second `at` against `loser`, as the
 * minute's pushes have left it: with the super minions of two lanes at its
 * walls, the base is open whoever defends it (E9, #1133).
 */
export function pushReach(
	state: MatchState,
	side: Side,
	loser: Pick<MatchState["blue"], "inhibitors">,
	at: number,
): Reach {
	const { nexusFrom } = state.context.rules.conversion;
	return state.minute >= nexusFrom && superMinions(loser, at)
		? OPEN
		: reach(state, side, at);
}
