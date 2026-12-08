import { ROLES } from "@rift-legends/contracts";
import type { MatchState } from "../state";

/** Red with `alive` players up through the whole window and the rest down. */
export const defended = (state: MatchState, alive: number, until: number) => ({
	...state,
	red: {
		...state.red,
		players: Object.fromEntries(
			ROLES.map((role, i) => [
				role,
				{
					...state.red.players[role],
					respawnAt: i < alive ? 0 : until,
					diedAt: 0,
				},
			]),
		) as typeof state.red.players,
	},
});

/** Blue with its first `down` players down until `until` and the rest up. */
export const outnumbered = (
	state: MatchState,
	down: number,
	until: number,
) => ({
	...state,
	blue: {
		...state.blue,
		players: Object.fromEntries(
			ROLES.map((role, i) => [
				role,
				{
					...state.blue.players[role],
					respawnAt: i < down ? until : 0,
					diedAt: 0,
				},
			]),
		) as typeof state.blue.players,
	},
});
