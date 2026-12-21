import { gameSecond } from "../player-state";
import type { MatchState } from "../state";

/**
 * `state` with blue's Baron buff until minute `expires`, as the match leaves
 * it: Baron fell at the start of the buff, three minutes earlier, so its
 * respawn second is set too (#1478).
 */
export const withBaron = (state: MatchState, expires: number): MatchState => ({
	...state,
	objectives: {
		...state.objectives,
		baron:
			gameSecond(expires - 3, 0) + state.context.rules.objectives.baron.respawn,
	},
	blue: { ...state.blue, buffs: { ...state.blue.buffs, baron: expires } },
});
