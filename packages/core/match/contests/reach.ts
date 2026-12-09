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

/** A reach with nothing left to stop it. */
const OPEN: Reach = { closing: true, pressing: true };

/**
 * Players more than the defenders that a side needs up to go past what it
 * closes with: five against three (C1, E8, #1133).
 */
const LEAD = 2;

/**
 * The reach of `side` at second `at`: from the 21st minute on, it closes
 * against `closeWithUp` defenders up. A first inhibitor falls against one
 * more, and so does the nexus with the baron's buff (C1), but only to a side
 * that has a lead of two players: five against three. Every other inhibitor
 * falls by the same rule as the first: a window that has started its close
 * goes further (`windowReach`, plan 39 §9, #1192).
 * A tower of the nexus, in three minutes back, and an inhibitor, in five,
 * are worth nothing to a team that cannot press on.
 *
 * The baron's buff counts until its last minute: games a four-against-three
 * or a spent buff ended were not the ones the pros end (K21, K40, #1133).
 */
export function reach(state: MatchState, side: Side, at: number): Reach {
	if (state.minute < state.context.rules.conversion.nexusFrom) return SHORT;
	const rival = other(side);
	const up = upAt(state, at);
	const defenders = up[rival].length;
	const ahead = up[side].length - defenders >= LEAD;
	const { closeWithUp } = state.context.rules.conversion;
	const buffed = state[side].buffs.baron > state.minute + 1;
	const closes = closeWithUp + (buffed && ahead ? 1 : 0);
	return {
		closing: defenders <= closes,
		pressing: defenders <= closes || (ahead && defenders <= closeWithUp + 1),
	};
}

/**
 * The reach of a conversion window of `side` at second `at`: once it has
 * started with the rival's base open, it closes against one defender more
 * than `closeWithUp` with a lead of two players: five against three. Pro
 * teams take the base in one go as the third defender comes back (R1), less
 * the more of their own they lost: 76, 61, 37 and 18 % with 0 to 3 dead
 * (E, plan 39 §9, #1192).
 */
export function windowReach(
	state: MatchState,
	side: Side,
	at: number,
	started: boolean,
): Reach {
	const usual = reach(state, side, at);
	if (usual.closing || !started) return usual;
	const { closeWithUp, nexusFrom } = state.context.rules.conversion;
	if (state.minute < nexusFrom || !inhibitorDown(state[other(side)], at)) {
		return usual;
	}
	const up = upAt(state, at);
	const defenders = up[other(side)].length;
	const ahead = up[side].length - defenders >= LEAD;
	return ahead && defenders <= closeWithUp + 1 ? OPEN : usual;
}

/**
 * With an inhibitor of `loss` down from the 21st minute on, its super
 * minions are at the walls of the base (E9, #1133).
 */
export function minionsAtTheWalls(
	state: MatchState,
	loss: Pick<MatchState["blue"], "inhibitors">,
	at: number,
) {
	return (
		state.minute >= state.context.rules.conversion.nexusFrom &&
		inhibitorDown(loss, at)
	);
}

/**
 * The reach of a push of `side` at second `at` against `loser`, as the
 * minute's pushes have left it: with the super minions at the walls, the
 * whole base is in reach, and the defenders up decide how likely it falls
 * (`basePushChance`, D1, #1192).
 */
export function pushReach(
	state: MatchState,
	side: Side,
	loser: Pick<MatchState["blue"], "inhibitors">,
	at: number,
): Reach {
	return minionsAtTheWalls(state, loser, at) ? OPEN : reach(state, side, at);
}
