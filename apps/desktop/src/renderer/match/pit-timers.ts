import type { MatchView, PitTimers } from "@rift-legends/contracts";

/** What each pit holds next at `second` of the replay (#886). */
export function pitsAt(
	_match: MatchView,
	_index: number,
	_second: number,
): PitTimers | undefined {
	return undefined;
}
