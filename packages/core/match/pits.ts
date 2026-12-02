import type { PitTimers } from "@rift-legends/contracts";
import { max } from "../math";
import { grubUp, LEAVES, objectiveUp } from "./contests/objectives";
import type { MatchState } from "./state";

type Pit = keyof PitTimers;
type Kind = PitTimers[Pit]["objective"];

/** What can come to each pit, in the order a tie goes. */
const KINDS: Readonly<Record<Pit, readonly Kind[]>> = {
	dragon: ["dragon", "elder"],
	baron: ["grub", "herald", "baron"],
};

const up = (state: MatchState, kind: Kind) =>
	kind === "grub" ? grubUp(state) : objectiveUp(state, kind);

/**
 * The first minute from the next one in which `kind` can be contested if
 * nothing changes before, by the very checks the contests use; null if it
 * never will (the grubs or the herald have left, the dragons ended).
 */
function firstUp(state: MatchState, kind: Kind) {
	const minute = max(state.minute + 1, state.objectives[kind]);
	return up({ ...state, minute }, kind) ? minute : null;
}

/** Second of the game minute `minute` starts at. */
const startOf = (minute: number) => (minute - 1) * 60;

function pit<P extends Pit>(state: MatchState, which: P): PitTimers[P] {
	let next: { kind: Kind; minute: number } | null = null;
	for (const kind of KINDS[which]) {
		const minute = firstUp(state, kind);
		if (minute !== null && (next === null || minute < next.minute)) {
			next = { kind, minute };
		}
	}
	// A pit always has something to come: a dragon or the elder, the baron.
	if (next === null) throw new Error(`Nothing comes to the ${which} pit`);
	const leaves =
		next.kind === "grub" || next.kind === "herald"
			? LEAVES[next.kind](state.context.rules.objectives)
			: null;
	return {
		objective: next.kind,
		at: startOf(next.minute),
		until: leaves === null ? null : startOf(leaves),
	} as PitTimers[P];
}

/**
 * What each pit holds next after `state`'s minute (#886): read only, by the
 * rules the simulation plays, so the screen can tell when it spawns.
 */
export const pitTimers = (state: MatchState): PitTimers => ({
	dragon: pit(state, "dragon"),
	baron: pit(state, "baron"),
});
