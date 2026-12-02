import type { PitTimers } from "@rift-legends/contracts";
import type { MatchState } from "./state";

/** What each pit holds next after `state`'s minute (#886). */
export function pitTimers(_state: MatchState): PitTimers {
	throw new Error("not implemented");
}
