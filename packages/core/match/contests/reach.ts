import type { Side } from "@rift-legends/contracts";
import { upAt } from "../presence";
import { type MatchState, other } from "../state";

/**
 * How far a push or a window of `side` can go at a second of the game,
 * from the defenders the rival has up (plan 38, #1115).
 */
export interface Reach {
	/** The game can end: the nexus towers and the nexus are open (E6). */
	readonly closing: boolean;
	/** The inhibitor can fall: the rival is nearly beaten (E8). */
	readonly pressing: boolean;
}

/** A reach that stops at the towers of the lanes. */
export const SHORT: Reach = { closing: false, pressing: false };

/**
 * Defenders a side closes against: the rules' `closeWithUp`, and one more
 * while it has the baron's or the elder's buff, which makes its minions and
 * its execution too much to stop (C1).
 */
export function closeWith(state: MatchState, side: Side) {
	const { buffs } = state[side];
	const buffed = buffs.baron > state.minute || buffs.elder > state.minute;
	return state.context.rules.conversion.closeWithUp + (buffed ? 1 : 0);
}

/**
 * The reach of `side` at second `at`: from the 21st minute on, it closes
 * against `closeWith` defenders up and takes an inhibitor against one more.
 * A tower of the nexus, in three minutes back, and an inhibitor, in five,
 * are worth nothing to a team that cannot press on.
 */
export function reach(state: MatchState, side: Side, at: number): Reach {
	if (state.minute < state.context.rules.conversion.nexusFrom) return SHORT;
	const defenders = upAt(state, at)[other(side)].length;
	const allowed = closeWith(state, side);
	return { closing: defenders <= allowed, pressing: defenders <= allowed + 1 };
}
