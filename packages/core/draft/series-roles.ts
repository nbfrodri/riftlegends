import type { Emitted, Outcome } from "../server/dispatcher";
import {
	assignRoles,
	type GameDraft,
	type Roles,
	reassignRoles,
	turn,
} from "./game";
import { done, fail } from "./outcome";
import type { SeriesState } from "./series";

interface RolesPayload {
	readonly team: string;
	readonly roles: Roles;
}

/**
 * `draft.roles`: a team assigns its champions to the five roles when it is its
 * turn, and may change them once both have assigned, until the game is played
 * (#1283).
 */
export const rolesCommand = (
	state: SeriesState,
	{ team, roles }: RolesPayload,
): Outcome<SeriesState> => {
	if (state.phase === "over") return fail("series-over");
	const again = state.phase === "result";
	if (!state.config || (state.phase !== "draft" && !again)) {
		return fail("wrong-action", { expected: "roles" });
	}
	// Only the user's team: the AI keeps the roles it assigned.
	if (again && state.config.ai?.[state.config.teams.indexOf(team)]) {
		return fail("not-your-turn", { team });
	}
	const draft = state.draft as GameDraft;
	const next = again
		? reassignRoles(draft, team, roles)
		: assignRoles(draft, team, roles);
	if (!next.ok) return next;
	const fact: Emitted = {
		type: "draft.rolesAssigned",
		game: state.game,
		team,
		roles,
	};
	return done(
		{
			...state,
			draft: next.value,
			phase: turn(next.value) ? "draft" : "result",
		},
		fact,
	);
};
