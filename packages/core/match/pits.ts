import type { PitTimers } from "@rift-legends/contracts";
import { max } from "../math";
import { despawnOf, objectiveUp } from "./contests/objectives";
import type { MatchState } from "./state";

type Pit = keyof PitTimers;
type Kind = PitTimers[Pit]["objective"];

/** What can come to each pit, in the order a tie goes. */
const KINDS: Readonly<Record<Pit, readonly Kind[]>> = {
	dragon: ["dragon", "elder"],
	baron: ["grub", "herald", "baron"],
};

/**
 * The first second from the next minute on in which `kind` can be contested
 * if nothing changes before, by the very check the contests use (#904); null
 * if it never will (the grubs or the herald have left, the dragons ended).
 */
function firstUp(state: MatchState, kind: Kind) {
	const at = max(state.minute * 60, state.objectives[kind]);
	return objectiveUp(state, kind, at) ? at : null;
}

function pit<P extends Pit>(state: MatchState, which: P): PitTimers[P] {
	let next: { kind: Kind; at: number } | null = null;
	for (const kind of KINDS[which]) {
		const at = firstUp(state, kind);
		if (at !== null && (next === null || at < next.at)) {
			next = { kind, at };
		}
	}
	// A pit always has something to come: a dragon or the elder, the baron.
	if (next === null) throw new Error(`Nothing comes to the ${which} pit`);
	return {
		objective: next.kind,
		at: next.at,
		until: despawnOf(state, next.kind) ?? null,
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
