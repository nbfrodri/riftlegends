import type { Side } from "@rift-legends/contracts";
import type { MatchCause } from "../cause-keys";
import { inhibitorDown, type MatchState, other } from "../state";
import { baronPressure, hasNumbers } from "./reach";
import { BASE_TIER } from "./siege-chances";

/** The marks of a siege against defenders who are up: with the baron, or with only the lanes open. */
const BARON_SIEGE: MatchCause = { key: "baronSiege", points: 0 };
const OPEN_LANES: MatchCause = { key: "openLanes", points: 0 };

/**
 * Why `side` takes its first structures of the base at second `at` from a
 * rival who is not beaten in numbers (#1951): marks of no points, which moved
 * no chance of the event.
 */
export function siegeMarks(
	state: MatchState,
	side: Side,
	next: { readonly kind: string; readonly tier?: number },
	at: number,
): readonly MatchCause[] {
	const inBase = next.kind === "inhibitor" || next.tier === BASE_TIER;
	if (!inBase || inhibitorDown(state[other(side)], at)) return [];
	if (hasNumbers(state, side, at)) return [];
	return [baronPressure(state, side, at) ? BARON_SIEGE : OPEN_LANES];
}
