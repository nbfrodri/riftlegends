import type { Side } from "@rift-legends/contracts";
import { upAt } from "../presence";
import { inhibitorDown, type MatchState, other } from "../state";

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

/**
 * Defenders a side closes against: the rules' `closeWithUp`, and one more
 * while it has the baron's or the elder's buff, which makes its minions and
 * its execution too much to stop (C1).
 */
function closeWith(state: MatchState, side: Side) {
	const { buffs } = state[side];
	const buffed = buffs.baron > state.minute || buffs.elder > state.minute;
	return state.context.rules.conversion.closeWithUp + (buffed ? 1 : 0);
}

/**
 * The reach of `side` at second `at`: from the 21st minute on, it closes
 * against `closeWith` defenders up and takes a first inhibitor against one
 * more; with one down already, the base is open and the rest fall as they come.
 * A tower of the nexus, in three minutes back, and an inhibitor, in five,
 * are worth nothing to a team that cannot press on.
 */
export function reach(
	state: MatchState,
	side: Side,
	at: number,
	/** Defenders more than it closes with that still leave the first inhibitor open: one in a window, none in a push. */
	slack = 1,
): Reach {
	if (state.minute < state.context.rules.conversion.nexusFrom) return SHORT;
	const rival = other(side);
	const defenders = upAt(state, at)[rival].length;
	const allowed = closeWith(state, side);
	return {
		closing: defenders <= allowed,
		pressing: defenders <= allowed + slack || inhibitorDown(state[rival], at),
	};
}
