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
