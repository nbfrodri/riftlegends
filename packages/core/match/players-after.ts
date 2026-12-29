import type { MatchEvent } from "@rift-legends/contracts";
import { ultHaste } from "./drakes";
import { markDeaths, markSpent } from "./player-state";
import type { MatchState } from "./state";

/** The players once `e` is played: its victims down, what it spent on cooldown. */
export const playersAfter = (state: MatchState, e: MatchEvent) =>
	markSpent(markDeaths(state, e), e, (side, role) =>
		ultHaste(state, side, role),
	);

/**
 * `state` with only the players of `event` marked, for what the same contest
 * plays after it: who fell is down and what was spent is not spent again.
 */
export function withPlayersOf(
	state: MatchState,
	event: Omit<MatchEvent, "game" | "minute">,
): MatchState {
	const { game } = state.context;
	const { minute } = state;
	const { blue, red } = playersAfter(state, { game, minute, ...event });
	return {
		...state,
		blue: { ...state.blue, players: blue },
		red: { ...state.red, players: red },
	};
}
